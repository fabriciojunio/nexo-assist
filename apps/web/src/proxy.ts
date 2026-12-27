import { NextResponse, type NextRequest } from 'next/server';
import { bodyTooLarge, isTrustedOrigin, needsLogin, securityHeaders, sessionCookieName } from './web/security.ts';

const METHODS = ['GET', 'HEAD', 'POST'];

/** Primeira barreira de toda requisição. Quem pode ver o quê é decidido perto do dado. */
export function proxy(request: NextRequest): NextResponse {
  const appUrl = new URL(process.env.APP_URL ?? 'http://localhost:3000');
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const headers = securityHeaders({
    nonce,
    isDev: process.env.NODE_ENV === 'development',
    https: appUrl.protocol === 'https:',
  });
  const deny = (status: number, message: string) => NextResponse.json({ error: message }, { status, headers });

  const { method } = request;
  if (!METHODS.includes(method)) return deny(405, 'Método não permitido.');
  if (!isTrustedOrigin(method, request.headers, appUrl.origin)) return deny(403, 'Origem não permitida.');
  if (bodyTooLarge(method, request.headers)) return deny(413, 'Requisição grande demais.');

  const hasCookie = request.cookies.has(sessionCookieName(appUrl.href));
  if (needsLogin(request.nextUrl.pathname, hasCookie)) {
    const location = new URL('/login', appUrl).href;
    return new NextResponse(null, {
      status: 307,
      headers: { ...headers, location, 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const forwarded = new Headers(request.headers);
  forwarded.set('x-nonce', nonce);
  forwarded.set('content-security-policy', headers['Content-Security-Policy'] ?? '');
  const response = NextResponse.next({ request: { headers: forwarded } });
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|icon.svg).*)'] };
