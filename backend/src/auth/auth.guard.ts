import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FirebaseService } from '../firebase/firebase.service';
import { PrismaService } from '../prisma/prisma.service';
import { DecodedIdToken } from 'firebase-admin/auth';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private firebase: FirebaseService,
    private prisma: PrismaService,
    private reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Routes @Public() : pas d'authentification requise
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];

    // Vérifie que le header Authorization existe et est bien formé
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token manquant');
    }

    const token = authHeader.split(' ')[1];

    // 1. Vérifie le token avec Firebase — seul le token peut échouer ici
    let decoded: DecodedIdToken;
    try {
      decoded = await this.firebase.verifyToken(token);
    } catch {
      throw new UnauthorizedException('Token invalide ou expiré');
    }

    // 2. Cherche l'utilisateur dans PostgreSQL via firebase_uid
    // (les erreurs Prisma remontent telles quelles : ce ne sont pas des 401)
    const user = await this.prisma.utilisateur.findUnique({
      where: { firebaseUid: decoded.uid },
      include: { profil: true },
    });

    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }

    if (user.estBanni) {
      throw new UnauthorizedException('Compte suspendu');
    }

    if (!user.estActif || user.deletedAt) {
      throw new UnauthorizedException('Compte désactivé');
    }

    // 3. Attache l'utilisateur à la requête — accessible dans tous les controllers
    request.user = user;
    return true;
  }
}
