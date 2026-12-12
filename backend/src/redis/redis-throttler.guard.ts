import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { RedisService } from './redis.service';
import { SecurityService } from '../security/security.service';

export interface ThrottleOptions {
  ttl: number; // Time window in seconds
  limit: number; // Max requests per window
  blockDuration?: number; // Block duration after exceeding (seconds)
}

const defaultOptions: ThrottleOptions = {
  ttl: 60, // 1 minute window
  limit: 100, // 100 requests per minute
  blockDuration: 300, // 5 minutes block
};

export const THROTTLE_OPTIONS_KEY = 'throttle:options';

/**
 * Optimized Redis-based Throttler
 * - Minimal storage: only counters per key
 * - Fast expiration
 * - Graceful fallback if Redis is down
 */
@Injectable()
export class RedisThrottlerGuard implements CanActivate {
  private readonly logger = new Logger(RedisThrottlerGuard.name);

  constructor(
    private redisService: RedisService,
    private reflector: Reflector,
    private securityService: SecurityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const key = this.getKey(request);

    // Get options from metadata or use defaults
    const options =
      this.reflector.get<ThrottleOptions>(
        THROTTLE_OPTIONS_KEY,
        context.getHandler(),
      ) || defaultOptions;

    // If Redis is down, fall back to in-memory counters (per process)
    if (!this.redisService.isConnected()) {
      // Repli en memoire: le throttle reste actif meme sans Redis
      return this.memoryCheck(key, options);
    }

    try {
      // Check if currently blocked
      const blockKey = `block:${key}`;
      const isBlocked = await this.redisService.exists(blockKey);

      if (isBlocked) {
        const ttl = await this.redisService.ttl(blockKey);
        throw new HttpException(
          {
            success: false,
            message: 'Trop de requêtes. Veuillez réessayer plus tard.',
            retryAfter: ttl,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      // Increment counter
      const counterKey = `rate:${key}`;
      const count = await this.redisService.incr(counterKey, options.ttl);

      // Check if limit exceeded
      if (count > options.limit) {
        // Block the client
        await this.redisService.set(
          blockKey,
          '1',
          options.blockDuration || 300,
        );

        // Clean up counter
        await this.redisService.del(counterKey);

        // Enregistrer l'IP comme suspecte : a 10 occurrences elle est bloquee 1h
        try {
          await this.securityService.recordSuspiciousIp(
            this.getClientIp(request),
            'rate_limit',
          );
        } catch {
          // ne jamais bloquer la reponse 429 a cause de la télémétrie
        }

        throw new HttpException(
          {
            success: false,
            message:
              'Limite de requêtes dépassée. Veuillez réessayer plus tard.',
            retryAfter: options.blockDuration,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      return true;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      // Redis error - log and allow (fail open)
      this.logger.warn(`Throttling check failed: ${(error as Error).message}`);
      return this.memoryCheck(key, options);
    }
  }

  /**
   * Generate throttle key from request
   * Combines IP + userId if available
   */
  private getKey(request: Request): string {
    const ip = this.getClientIp(request);
    const userId = (request as Request & { user?: { id: string } }).user?.id;

    // If authenticated, use userId (more precise)
    // Otherwise use IP
    if (userId) {
      return `u:${userId}`;
    }

    // Normalize IP (handle IPv6)
    const normalizedIp = ip.replace(/:/g, '_');
    return `ip:${normalizedIp}`;
  }

  // Repli: compteurs en memoire du process quand Redis est indisponible
  // (sans cela le throttle, dont celui du login, serait desactive).
  private memory = new Map<
    string,
    { count: number; resetAt: number; blockedUntil: number }
  >();

  private memoryCheck(key: string, options: ThrottleOptions): boolean {
    const now = Date.now();
    if (this.memory.size > 10000) {
      for (const [k, v] of this.memory) {
        if (v.resetAt < now && v.blockedUntil < now) this.memory.delete(k);
      }
    }
    let e = this.memory.get(key);
    if (!e || (e.resetAt < now && e.blockedUntil < now)) {
      e = { count: 0, resetAt: now + options.ttl * 1000, blockedUntil: 0 };
      this.memory.set(key, e);
    }
    if (e.blockedUntil > now) {
      throw new HttpException(
        {
          success: false,
          message: 'Trop de requetes. Veuillez reessayer plus tard.',
          retryAfter: Math.ceil((e.blockedUntil - now) / 1000),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (e.resetAt < now) {
      e.count = 0;
      e.resetAt = now + options.ttl * 1000;
    }
    e.count += 1;
    if (e.count > options.limit) {
      e.blockedUntil = now + (options.blockDuration || 300) * 1000;
      throw new HttpException(
        {
          success: false,
          message: 'Limite de requetes depassee. Veuillez reessayer plus tard.',
          retryAfter: options.blockDuration,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }

  private getClientIp(request: Request): string {
    // X-Forwarded-For n'est fiable que derrière un proxy de confiance (TRUST_PROXY=1),
    // sinon un client pourrait tourner les IPs pour contourner le rate-limit.
    if (process.env.TRUST_PROXY) {
      const forwarded = request.headers['x-forwarded-for'];
      if (forwarded) {
        return String(forwarded).split(',')[0].trim();
      }
      const realIp = request.headers['x-real-ip'];
      if (realIp) return String(realIp);
    }
    return request.ip || request.socket?.remoteAddress || 'unknown';
  }
}
