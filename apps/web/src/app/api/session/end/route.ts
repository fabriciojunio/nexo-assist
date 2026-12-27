import { cookies } from 'next/headers';
import { sessionCookie } from '../../../../server/http.ts';
import { runtime } from '../../../../server/runtime.ts';

export async function POST(): Promise<Response> {
  const app = await runtime();
  const jar = await cookies();
  const name = sessionCookie(app);
  const token = jar.get(name)?.value;
  if (token) await app.accounts.signOut(token);
  jar.delete(name);
  return Response.json({ ok: true });
}
