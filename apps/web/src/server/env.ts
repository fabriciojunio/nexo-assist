import { SIMULATED } from '@nexo/agent';
import { z } from 'zod';

const secret = z.string().min(32, 'use pelo menos 32 caracteres');
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const schema = z.object({
  APP_URL: z.url().default('http://localhost:3000'),
  WEB_DB: z.string().default('./data/nexo.db'),
  TICKETS_URL: z.url().default('http://127.0.0.1:4000'),
  TICKETS_SERVICE_TOKEN: secret,
  METRICS_TOKEN: optional(secret),
  DEMO_PASSWORD: z.string().min(10),
  AGENT_MODEL: z.string().default(SIMULATED),
  AGENT_BASE_URL: optional(z.url()),
  AGENT_API_KEY: optional(z.string()),
  /** Teto de turnos por dia em toda a instalação: limita o gasto com o modelo. */
  AGENT_DAILY_TURNS: z.coerce.number().int().positive().default(500),
  LOG_LEVEL: z.string().optional(),
});
export type Env = z.infer<typeof schema>;

export function readEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  // Só o nome da variável e o motivo: o valor pode ser um segredo.
  const problems = result.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`);
  throw new Error(`Configuração inválida. ${problems.join('; ')}`);
}
