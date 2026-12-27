import { secretsMatch } from '@nexo/telemetry';
import { runtime } from '../../server/runtime.ts';

/** Sem token configurado, ou com token errado, a rota responde como se não existisse. */
export async function GET(request: Request): Promise<Response> {
  const { env, metrics } = await runtime();
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  if (!env.METRICS_TOKEN || !secretsMatch(token, env.METRICS_TOKEN)) return new Response(null, { status: 404 });
  return new Response(await metrics.registry.metrics(), { headers: { 'content-type': metrics.registry.contentType } });
}
