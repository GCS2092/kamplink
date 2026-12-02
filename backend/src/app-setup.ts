import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor';

// Configuration HTTP partagée entre main.ts et les tests e2e
// (pipes, filters, interceptors, versioning, swagger, CORS, helmet)
export function configureApplication(app: INestApplication) {
  // Derriere un reverse proxy (Render, Railway, Nginx...), definir TRUST_PROXY=1 dans .env
  // pour que req.ip soit la vraie IP du client (sinon toutes les requetes partagent l'IP du proxy)
  if (process.env.TRUST_PROXY) {
    app
      .getHttpAdapter()
      .getInstance()
      .set(
        'trust proxy',
        Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY,
      );
  }

  // ─────────────────────────────────────────
  // SÉCURITÉ
  // ─────────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  // CORS configuré pour le frontend
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3001',
    credentials: true,
  });

  // ─────────────────────────────────────────
  // API VERSIONING
  // defaultVersion '1' explicite : sans lui Nest n'ajoute AUCUN segment de version
  // (undefined par defaut) et les routes seraient /api/... au lieu de /api/v1/...
  // ─────────────────────────────────────────
  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // ─────────────────────────────────────────
  // VALIDATION
  // ─────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // ─────────────────────────────────────────
  // EXCEPTION FILTER GLOBAL
  // ─────────────────────────────────────────
  app.useGlobalFilters(new AllExceptionsFilter());

  // ─────────────────────────────────────────
  // LOGGING INTERCEPTOR
  // ─────────────────────────────────────────
  app.useGlobalInterceptors(new LoggingInterceptor());

  // ─────────────────────────────────────────
  // RESPONSE TRANSFORM INTERCEPTOR
  // ─────────────────────────────────────────
  app.useGlobalInterceptors(new ResponseTransformInterceptor());

  // ─────────────────────────────────────────
  // SWAGGER DOCUMENTATION
  // Desactivee en production : evite d'exposer la surface complete de
  // l'API publiquement. Definir ENABLE_SWAGGER=1 pour la forcer.
  // ─────────────────────────────────────────
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ENABLE_SWAGGER !== '1'
  ) {
    return;
  }

  const config = new DocumentBuilder()
    .setTitle('CampusLink API')
    .setDescription('API pour la plateforme sociale académique CampusLink')
    .setVersion('1.0.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Entrez votre token Firebase',
    })
    .addTag('auth', 'Authentification Firebase (login OTP)')
    .addTag('users', 'Utilisateurs, profils, vérification, administration')
    .addTag('espaces', 'Espaces communautaires')
    .addTag('canaux', 'Canaux de discussion')
    .addTag('Messages', 'Messages, votes et réputation')
    .addTag('documents', 'Documents partagés')
    .addTag('document-dossiers', 'Dossiers de documents')
    .addTag('document-categories', 'Catégories de documents')
    .addTag('opportunites', 'Opportunités professionnelles')
    .addTag('candidatures', 'Candidatures aux opportunités')
    .addTag('entreprises', 'Entreprises partenaires')
    .addTag('favoris', 'Favoris utilisateur')
    .addTag('notifications', 'Notifications utilisateur')
    .addTag('signalements', 'Signalements et modération')
    .addTag('liste-etudiants', 'Listes étudiantes')
    .addTag('reactions', 'Réactions')
    .addTag('security', 'Gestion des IPs bloquées (admin)')
    .addTag('uploads', 'Upload et téléchargement de fichiers')
    .addTag('health', 'Healthcheck')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);
}
