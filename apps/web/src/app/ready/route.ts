import { runtime } from '../../server/runtime.ts';

/** Pronto quando a configuração é válida e o banco responde. O legado cair não tira o chat do ar. */
export async function GET(): Promise<Response> {
  try {
    (await runtime()).database.prepare('SELECT 1').get();
    return Response.json({ status: 'ok' });
  } catch {
    return Response.json({ status: 'unavailable' }, { status: 503 });
  }
}
