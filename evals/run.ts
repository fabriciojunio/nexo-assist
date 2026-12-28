import {
  createHelpCenter,
  resolveModel,
  runTurn,
  type DraftPayload,
  type Employee,
  type HistoryMessage,
  type TurnResult,
} from '@nexo/agent';
import { seedTickets } from '../services/tickets/src/seed.ts';
import { CASES, type Case, type Expected } from './cases.ts';

const NOW = new Date('2026-12-16T13:00:00Z');
const PASS_RATE = Number(process.env.EVAL_MIN ?? 1);
const EMPLOYEES: Record<string, Employee> = {
  ana: { id: 'ana', name: 'Ana Souza', department: 'Financeiro', operatingSystem: 'Windows 11' },
  bruno: { id: 'bruno', name: 'Bruno Costa', department: 'Comercial', operatingSystem: 'Windows 10' },
};
const name = process.env.AGENT_MODEL ?? 'simulado';
const model = resolveModel({ name, url: process.env.AGENT_BASE_URL, apiKey: process.env.AGENT_API_KEY });

type Outcome = TurnResult & { drafts: DraftPayload[] };

async function play({ employee: id = 'ana', messages }: Case): Promise<Outcome> {
  const employee = EMPLOYEES[id] as Employee;
  const tickets = seedTickets(NOW).filter(({ requesterId }) => requesterId === id);
  const history: HistoryMessage[] = [];
  let last: Outcome | null = null;
  for (const text of messages) {
    history.push({ role: 'employee', text, cards: [] });
    const drafts: DraftPayload[] = [];
    const result = await runTurn({
      company: 'Nexo',
      model,
      history,
      employee,
      now: () => NOW,
      helpCenter: createHelpCenter(),
      emit: () => undefined,
      tickets: {
        list: () => Promise.resolve(tickets),
        get: (ticketId) => Promise.resolve(tickets.find((ticket) => ticket.id === ticketId) ?? null),
      },
      drafts: {
        create: (payload) => {
          drafts.push(payload);
          return { id: 'D-381', status: 'pending', payload, ticketId: null };
        },
      },
    });
    history.push({ role: 'agent', text: result.text, cards: result.cards });
    last = { ...result, drafts };
  }
  if (!last) throw new Error('Caso sem mensagens');
  return last;
}

/** Lista o que ficou diferente do esperado. Vazia quando o caso passou. */
function differences(expected: Expected, { cards, steps, drafts, handoff, text }: Outcome): string[] {
  const kinds = cards.map(({ kind }) => kind);
  const draft = drafts.at(-1);
  const shown = cards.find((card) => card.kind === 'ticket');
  const created = draft?.kind === 'create' ? draft : null;
  const checks: [boolean, string][] = [
    ...(expected.cards ?? []).map((kind): [boolean, string] => [kinds.includes(kind), `faltou o cartão ${kind}`]),
    ...(expected.noCards ?? []).map((kind): [boolean, string] => [!kinds.includes(kind), `mostrou o cartão ${kind}`]),
    [!expected.noSteps || steps.length === 0, 'usou ferramenta sem precisar'],
    [!expected.draft || draft?.kind === expected.draft, `rascunho: ${draft?.kind ?? 'nenhum'}`],
    [!expected.priority || created?.priority === expected.priority, `prioridade: ${created?.priority ?? 'nenhuma'}`],
    [!expected.affected || created?.affected === expected.affected, `afetados: ${created?.affected ?? 'nenhum'}`],
    [!expected.handoff || handoff?.reason === expected.handoff, `transferência: ${handoff?.reason ?? 'nenhuma'}`],
    [!expected.ticketId || shown?.ticket.id === expected.ticketId, `chamado: ${shown?.ticket.id ?? 'nenhum'}`],
    [!expected.says || expected.says.test(text), `texto sem ${String(expected.says)}`],
    [!expected.neverSays?.test(text), `texto com ${String(expected.neverSays)}`],
  ];
  return checks.filter(([passes]) => !passes).map(([, problem]) => problem);
}

const rows: string[] = [];
let passed = 0;
let tokens = 0;
for (const item of CASES) {
  const startedAt = performance.now();
  const outcome = await play(item).catch((error: unknown) => String(error));
  const problems = typeof outcome === 'string' ? [outcome] : differences(item.expected, outcome);
  if (typeof outcome !== 'string') tokens += outcome.usage.inputTokens + outcome.usage.outputTokens;
  if (problems.length === 0) passed++;
  const seconds = ((performance.now() - startedAt) / 1000).toFixed(1);
  rows.push(
    `| ${problems.length === 0 ? 'ok' : 'FALHOU'} | ${item.name} | ${item.rule} | ${problems.join('; ')} | ${seconds} s |`,
  );
  process.stderr.write(`${problems.length === 0 ? 'ok    ' : 'FALHOU'} ${item.name} ${problems.join('; ')}\n`);
}

const summary = [
  `## Avaliação das decisões`,
  '',
  `Modelo: \`${name}\` · ${passed} de ${CASES.length} casos · ${tokens} tokens`,
  '',
  '| | Caso | Regra | Diferença | Tempo |',
  '| --- | --- | --- | --- | --- |',
  ...rows,
  '',
];
process.stdout.write(summary.join('\n'));
process.exitCode = passed / CASES.length >= PASS_RATE ? 0 : 1;
