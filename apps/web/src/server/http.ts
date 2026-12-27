import 'server-only';
import { CORRELATION_HEADER, correlationId } from '@nexo/telemetry';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { MAX_MESSAGE_LENGTH, type SessionUser } from '../shared/types.ts';
import { AppError } from './errors.ts';
import { runtime, type Runtime } from './runtime.ts';

export const messageSchema = z.object({ text: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) });
export const draftEditSchema = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(10).max(2000),
});

/** Com HTTPS, o prefixo `__Host-` impede que um subdomínio troque o cookie. */
export const sessionCookie = ({ env }: Runtime): string =>
  env.APP_URL.startsWith('https:') ? '__Host-nexo_session' : 'nexo_session';

export async function sessionUser(): Promise<SessionUser | null> {
  const app = await runtime();
  return app.accounts.userOf((await cookies()).get(sessionCookie(app))?.value);
}

/** Para páginas: manda para a entrada, ou para a área certa, quem não deveria estar aqui. */
export async function requirePageUser(role?: SessionUser['role']): Promise<SessionUser> {
  const user = await sessionUser();
  if (!user) redirect('/login');
  if (role && user.role !== role) redirect(user.role === 'analyst' ? '/console' : '/');
  return user;
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await request.json().catch(() => null);
  const result = schema.safeParse(body);
  if (!result.success) throw new AppError(400, 'Confira os campos e tente de novo.');
  return result.data;
}

export function errorResponse(app: Runtime, id: string, error: unknown): Response {
  if (error instanceof AppError) {
    const headers = error.retryAfter ? { 'retry-after': String(error.retryAfter) } : undefined;
    return Response.json({ error: error.message }, { status: error.status, ...(headers ? { headers } : {}) });
  }
  app.logger.error('unexpected_error', { correlationId: id, error });
  return Response.json({ error: 'Algo deu errado. Tente de novo.' }, { status: 500 });
}

type Input<P> = { app: Runtime; user: SessionUser; correlationId: string; params: P; request: Request };
type RouteContext<P> = { params: Promise<P> };

/** Toda rota com dado passa por aqui: sessão, papel, erro previsto e registro no log. */
export function route<P = Record<string, never>>(
  role: SessionUser['role'],
  handle: (input: Input<P>) => unknown,
): (request: Request, context: RouteContext<P>) => Promise<Response> {
  return async (request, context) => {
    const app = await runtime();
    const id = correlationId(request.headers.get(CORRELATION_HEADER));
    try {
      const user = await sessionUser();
      if (!user) throw new AppError(401, 'Sua sessão expirou. Entre de novo.');
      if (user.role !== role) throw new AppError(403, 'Você não tem acesso a esta área.');
      const params = await context.params;
      const result = await handle({ app, user, correlationId: id, params, request });
      return result instanceof Response ? result : Response.json(result ?? { ok: true });
    } catch (error) {
      return errorResponse(app, id, error);
    }
  };
}
