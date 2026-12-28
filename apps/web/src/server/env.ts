import { randomBytes } from 'node:crypto';
import { SIMULATED } from '@nexo/agent';
import { z } from 'zod';

const secret = z.string().min(32, 'use pelo menos 32 caracteres');
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const schema = z
  .object({
    APP_URL: z.url().default('http://localhost:3000'),
    WEB_DB: z.string().default('./data/nexo.db'),
    /** Arquivo com os dados da empresa. Sem ele, a instalação é a demonstração. */
    COMPANY_FILE: optional(z.string()),
    /** Endereço do PostgreSQL. Sem ele, os dados ficam nos arquivos SQLite. */
    DATABASE_URL: optional(z.string()),
    /** Sobe o serviço de chamados dentro deste processo, para hospedagem que só aceita um. */
    TICKETS_EMBEDDED: z.stringbool().default(false),
    TICKETS_URL: z.url().default('http://127.0.0.1:4000'),
    TICKETS_SERVICE_TOKEN: optional(secret),
    /** Minutos sem uso até a demonstração voltar aos dados iniciais. Zero nunca apaga. */
    DEMO_RESET_MINUTES: z.coerce.number().int().min(0).default(0),
    METRICS_TOKEN: optional(secret),
    /** Pública, está no README: só abre contas inventadas. */
    DEMO_PASSWORD: z.string().min(10).default('demonstracao-nexo'),
    /** Mostra na entrada os botões que abrem as contas de demonstração. */
    DEMO_ACCESS: z.stringbool().default(false),
    AGENT_MODEL: z.string().default(SIMULATED),
    AGENT_BASE_URL: optional(z.url()),
    AGENT_API_KEY: optional(z.string()),
    /** Teto de turnos por dia em toda a instalação: limita o gasto com o modelo. */
    AGENT_DAILY_TURNS: z.coerce.number().int().positive().default(500),
    LOG_LEVEL: z.string().optional(),
  })
  .superRefine((env, context) => {
    if (!env.COMPANY_FILE) return;
    // Conta de senha pública e limpeza automática nunca convivem com dado de verdade.
    const reject = (name: string, message: string) => {
      context.addIssue({ code: 'custom', path: [name], message });
    };
    if (env.DEMO_ACCESS) reject('DEMO_ACCESS', 'use "false" com COMPANY_FILE');
    if (env.DEMO_RESET_MINUTES > 0) reject('DEMO_RESET_MINUTES', 'use 0 com COMPANY_FILE');
  })
  .transform((env, context) => {
    // Com o serviço embutido, o segredo não sai do processo: um novo a cada partida basta.
    const token = env.TICKETS_SERVICE_TOKEN ?? (env.TICKETS_EMBEDDED ? randomBytes(32).toString('hex') : undefined);
    if (token) return { ...env, TICKETS_SERVICE_TOKEN: token };
    context.addIssue({ code: 'custom', path: ['TICKETS_SERVICE_TOKEN'], message: 'rode npm run setup' });
    return z.NEVER;
  });
export type Env = z.infer<typeof schema>;

export function readEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  // Só o nome da variável e o motivo: o valor pode ser um segredo.
  const problems = result.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`);
  throw new Error(`Configuração inválida. ${problems.join('; ')}`);
}
