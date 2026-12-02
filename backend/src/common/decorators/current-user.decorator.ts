import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// Type de l'utilisateur attache a la requete par AuthGuard
// (utilisateur Prisma complet + profil, nullable)
export type AuthUser = Prisma.UtilisateurGetPayload<{
  include: { profil: true };
}>;

// Injecte req.user (pose par AuthGuard) dans les controllers.
// Usage : maRoute(@CurrentUser() user: AuthUser, ...)
// Avantage : typage fort + pas de 'as any' / 'unsafe' sur req.user.
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    return ctx.switchToHttp().getRequest().user;
  },
);
