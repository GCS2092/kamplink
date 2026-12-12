jest.mock('@sentry/node', () => ({ captureException: jest.fn() }));

import { HttpException, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/node';
import { AllExceptionsFilter } from './all-exceptions.filter';

function run(exception: unknown) {
  const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const req = { method: 'GET', url: '/api/v1/x' };
  const host: any = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) };
  new AllExceptionsFilter().catch(exception, host);
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
}

const prismaErr = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('boom', { code, clientVersion: 'test' });

beforeEach(() => (Sentry.captureException as jest.Mock).mockClear());

describe('AllExceptionsFilter', () => {
  it('HttpException: garde le statut et le message, pas d envoi a Sentry', () => {
    const { status, body } = run(new NotFoundException('Introuvable'));
    expect(status).toBe(404);
    expect(body).toEqual(
      expect.objectContaining({ success: false, message: 'Introuvable', statusCode: 404, path: '/api/v1/x' }),
    );
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('HttpException avec texte simple', () => {
    const { status, body } = run(new HttpException('Teapot', 418));
    expect(status).toBe(418);
    expect(body.message).toBe('Teapot');
  });

  it('erreurs de validation: la liste des messages est conservee', () => {
    const { body } = run(new BadRequestException(['a est requis', 'b est invalide']));
    expect(body.message).toEqual(['a est requis', 'b est invalide']);
  });

  it('retryAfter est transmis (limitation de debit)', () => {
    const { status, body } = run(new HttpException({ message: 'Trop', retryAfter: 30 }, 429));
    expect(status).toBe(429);
    expect(body.retryAfter).toBe(30);
  });

  it.each([
    ['P2002', 409],
    ['P2025', 404],
    ['P2003', 400],
  ])('erreur Prisma %s: statut %i, sans detail technique', (code, attendu) => {
    const { status, body } = run(prismaErr(code));
    expect(status).toBe(attendu);
    expect(body.message).not.toContain('boom');
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('erreur Prisma non geree: 500 envoye a Sentry', () => {
    const { status } = run(prismaErr('P2000'));
    expect(status).toBe(500);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('erreur inconnue: 500 generique sans fuite du message interne, envoyee a Sentry', () => {
    const { status, body } = run(new Error('mot de passe de la base = secret'));
    expect(status).toBe(500);
    expect(body.message).toBe('Erreur interne du serveur');
    expect(JSON.stringify(body)).not.toContain('secret');
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('valeur lancee qui n est pas une Error: 500', () => {
    const { status } = run('oups');
    expect(status).toBe(500);
  });
});