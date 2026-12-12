import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { AppModule } from './app.module';
import { configureApplication } from './app-setup';

async function bootstrap() {
  // Initialize Sentry
  const sentryDsn = process.env.SENTRY_DSN;
  if (sentryDsn) {
    Sentry.init({
      dsn: sentryDsn,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
      profilesSampleRate: Number(process.env.SENTRY_PROFILES_SAMPLE_RATE ?? 0.1),
    });
  }

  const app = await NestFactory.create(AppModule);
  configureApplication(app);

  // ─────────────────────────────────────────
  // DÉMARRAGE
  // ─────────────────────────────────────────
  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  const logger = new Logger('Bootstrap');
  logger.log(`🚀 CampusLink API démarrée sur http://localhost:${port}`);
  logger.log(`📚 Documentation Swagger: http://localhost:${port}/api/docs`);

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    logger.log('SIGTERM received - closing server gracefully');
    await app.close();
    process.exit(0);
  });
}
bootstrap().catch((err: unknown) => {
  new Logger('Bootstrap').error('Demarrage impossible', err instanceof Error ? err.stack : String(err));
  process.exit(1);
});