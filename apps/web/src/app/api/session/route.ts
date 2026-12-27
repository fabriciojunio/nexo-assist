import { correlationId } from '@nexo/telemetry';
import { cookies } from 'next/headers';
import { credentialsSchema } from '../../../server/accounts.ts';
import { errorResponse, readBody, sessionCookie } from '../../../server/http.ts';
import { runtime } from '../../../server/runtime.ts';

export async function POST(request: Request): Promise<Response> {
  const app = await runtime();
  try {
    const credentials = await readBody(request, credentialsSchema);
    const { token, expiresAt } = await app.accounts.signIn(credentials);
    await app.restartDemoIfIdle();
    (await cookies()).set(sessionCookie(app), token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: app.env.APP_URL.startsWith('https:'),
      path: '/',
      ...(credentials.remember ? { expires: expiresAt } : {}),
    });
    return Response.json({ home: (await app.accounts.userOf(token))?.role === 'analyst' ? '/console' : '/' });
  } catch (error) {
    return errorResponse(app, correlationId(null), error);
  }
}
