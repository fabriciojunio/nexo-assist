import {
  AFFECTED,
  canReopen,
  CATEGORIES,
  classifyPriority,
  deadlineFor,
  findDuplicate,
  isOpen,
  PRIORITY_LABEL,
  SLA,
  STATUS_LABEL,
  TICKET_TYPES,
  ticketIdSchema,
  WORK_IMPACTS,
} from '@nexo/core';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { buildHandoff } from './handoff.ts';
import type { TurnContext } from './turn-context.ts';
import { HANDOFF_REASONS, TicketsUnavailableError } from './types.ts';
import { toTicketView } from './view.ts';

const reason = z.string().max(160).describe('Por que esta ação agora, em uma frase curta para o funcionário ler');
const message = z.string().min(1).max(600).describe('Fala curta ao funcionário, em português, sem markdown');

const UNAVAILABLE = {
  error: 'tickets_unavailable',
  guidance:
    'O sistema de chamados está fora do ar agora. Diga isso com clareza, não invente dados e ofereça tentar de novo ou chamar um analista.',
};

/** Resultado de uma ação: o que o modelo recebe e o que a pessoa lê na trilha. */
type Outcome = { output: object; result: string };

/**
 * As ferramentas são criadas a cada turno, presas ao funcionário da sessão. O modelo nunca informa
 * de quem são os chamados, então não há argumento que ele possa trocar para ver dados de outro.
 */
export function createServiceDeskTools(turn: TurnContext) {
  const { employee, tickets, helpCenter, drafts, now } = turn.dependencies;

  /** Mede e registra a ação. Queda do sistema de chamados vira resposta, não exceção. */
  async function traced(label: string, why: string, action: () => Outcome | Promise<Outcome>): Promise<object> {
    const startedAt = performance.now();
    const record = (status: 'ok' | 'failed', result: string): void => {
      turn.addStep({ label, reason: why, result, status, ms: Math.round(performance.now() - startedAt) });
    };
    try {
      const { output, result } = await action();
      record('ok', result);
      return output;
    } catch (error) {
      if (!(error instanceof TicketsUnavailableError)) throw error;
      record('failed', 'O sistema de chamados não respondeu, mesmo após novas tentativas.');
      return UNAVAILABLE;
    }
  }

  const searchHelpCenter = createTool({
    id: 'searchHelpCenter',
    description: 'Busca artigos na central de ajuda. Use antes de responder dúvida ou abrir chamado.',
    inputSchema: z.object({ query: z.string().min(2).max(200), reason }),
    execute: ({ query, reason: why }) =>
      traced('buscou na central de ajuda', why, () => {
        const articles = helpCenter.search(query, employee.operatingSystem);
        const applicable = articles.filter((article) => article.applies);
        if (applicable.length > 0) {
          turn.addCard({ kind: 'sources', articles: applicable.map(({ id, title }) => ({ id, title })) });
        }
        const summary = articles.map(({ title, limitation }) => (limitation ? `${title} (${limitation})` : title));
        return {
          output: { articles },
          result: articles.length > 0 ? `Achou: ${summary.join('; ')}` : 'Nenhum artigo sobre o assunto.',
        };
      }),
  });

  const listMyTickets = createTool({
    id: 'listMyTickets',
    description:
      'Lista os chamados do funcionário. Com askWhich=true e mais de um aberto, mostra a lista para ele escolher e encerra a resposta.',
    inputSchema: z.object({ reason, askWhich: z.boolean().default(false) }),
    execute: ({ reason: why, askWhich }) =>
      traced('consultou seus chamados', why, async () => {
        const all = (await tickets.list()).filter((ticket) => isOpen(ticket) || canReopen(ticket, now()));
        const open = all.filter(isOpen).map((ticket) => toTicketView(ticket, now()));
        if (askWhich && open.length > 1) {
          turn.finish(`Você tem ${open.length} chamados abertos. Sobre qual deles quer saber?`, {
            kind: 'ticket-choice',
            tickets: open,
          });
        }
        return {
          output: {
            open: open.map(({ id, title, category, status, overdue }) => ({ id, title, category, status, overdue })),
            recentlyResolved: all
              .filter((ticket) => !isOpen(ticket))
              .map(({ id, title, category }) => ({ id, title, category })),
          },
          result:
            open.length > 0
              ? `${open.length} em aberto: ${open.map(({ id }) => id).join(', ')}.`
              : 'Nenhum chamado em aberto.',
        };
      }),
  });

  const getTicket = createTool({
    id: 'getTicket',
    description: 'Mostra a situação de um chamado do funcionário, com prazo e última atualização.',
    inputSchema: z.object({ ticketId: ticketIdSchema, reason }),
    execute: ({ ticketId, reason: why }) =>
      traced(`consultou o ${ticketId} e calculou o prazo`, why, async () => {
        const ticket = await tickets.get(ticketId);
        if (!ticket) {
          return {
            output: { error: 'not_found', guidance: 'Não há chamado seu com esse número. Peça para conferir.' },
            result: 'Nenhum chamado desta pessoa com esse número.',
          };
        }
        const view = toTicketView(ticket, now());
        turn.addCard({ kind: 'ticket', ticket: view });
        const sla = SLA[ticket.priority].label;
        return {
          output: {
            ...view,
            lastEntry: ticket.entries.at(-1)?.text ?? null,
            slaLabel: sla,
            guidance: view.overdue
              ? 'Prazo vencido: diga isso e use askQuestion com as opções "Falar com um analista", "Adicionar informação" e "Não, obrigado".'
              : 'Dentro do prazo: resuma a última atualização. O cartão já mostra os detalhes.',
          },
          result: `${STATUS_LABEL[ticket.status]}, prioridade ${PRIORITY_LABEL[ticket.priority]} (${sla}): ${view.overdue ? 'prazo vencido' : 'dentro do prazo'}.`,
        };
      }),
  });

  const askQuestion = createTool({
    id: 'askQuestion',
    description:
      'Faz UMA pergunta com 2 a 4 respostas prontas e encerra a resposta. Use quando faltar informação para decidir.',
    inputSchema: z.object({
      message,
      question: z.string().min(3).max(160),
      options: z.array(z.string().min(1).max(40)).min(2).max(4),
    }),
    execute: ({ message: text, question, options }) => {
      turn.finish(text, { kind: 'options', question, options });
      return Promise.resolve({ asked: true });
    },
  });

  const proposeTicket = createTool({
    id: 'proposeTicket',
    description:
      'Prepara o rascunho de um chamado novo e encerra a resposta. Não cria nada: o funcionário confirma na tela. A prioridade é calculada a partir dos fatos informados.',
    inputSchema: z.object({
      message,
      type: z.enum(TICKET_TYPES).describe('incident: algo parou. request: pedido de acesso, equipamento ou software'),
      category: z.enum(CATEGORIES),
      title: z.string().min(5).max(120),
      description: z
        .string()
        .min(10)
        .max(1000)
        .describe(
          'O que acontece, desde quando, mensagem de erro, sistema e o que já foi tentado. Só fatos ditos na conversa',
        ),
      affected: z.enum([...AFFECTED, 'unknown']).describe('unknown se o funcionário ainda não disse quem é afetado'),
      workImpact: z
        .enum(WORK_IMPACTS)
        .describe('stopped: não dá para trabalhar. degraded: atrapalha, há alternativa. planned: pedido sem urgência'),
      commitmentToday: z.boolean().describe('Há reunião, entrega ou prazo hoje que depende disso'),
      differentFrom: ticketIdSchema.optional().describe('Chamado parecido que o funcionário disse ser outro problema'),
    }),
    execute: (input) =>
      traced(
        'conferiu duplicidade, classificou a prioridade e montou o rascunho',
        'Todo chamado novo passa por essas três regras.',
        async () => {
          const { message: text, affected, workImpact, commitmentToday, differentFrom, ...content } = input;
          if (affected === 'unknown') {
            return {
              output: { error: 'missing_affected', guidance: 'Pergunte quem está sendo afetado com askQuestion.' },
              result: 'Faltou saber quem é afetado.',
            };
          }
          const others = (await tickets.list()).filter(({ id }) => id !== differentFrom);
          const duplicate = findDuplicate(others, content, now());
          if (duplicate) {
            const tool = duplicate.action === 'update' ? 'proposeUpdate' : 'proposeReopen';
            return {
              output: {
                error: 'possible_duplicate',
                ticket: { id: duplicate.ticket.id, title: duplicate.ticket.title, status: duplicate.ticket.status },
                guidance: `Não abra outro. Use ${tool} neste chamado, ou differentFrom se o funcionário já disse que é outro problema.`,
              },
              result: `Já existe o ${duplicate.ticket.id} (${duplicate.ticket.title}); não vai duplicar.`,
            };
          }
          const { priority, reason: priorityReason } = classifyPriority({ affected, workImpact, commitmentToday });
          const draft = await drafts.create({
            kind: 'create',
            ...content,
            affected,
            priority,
            priorityReason,
            deadline: deadlineFor(priority, now()).toISOString(),
          });
          turn.finish(text, { kind: 'draft', draftId: draft.id });
          if (priority === 'critical') {
            turn.handoff = buildHandoff(
              { reason: 'critical', summary: `${content.title}. ${content.description}` },
              now(),
            );
            turn.addCard({ kind: 'handoff', handoff: turn.handoff });
          }
          return {
            output: { draftId: draft.id, priority },
            result: `Prioridade ${PRIORITY_LABEL[priority]}, porque ${priorityReason}. Prazo de ${SLA[priority].label}.`,
          };
        },
      ),
  });

  const noteInput = z.object({
    message,
    ticketId: ticketIdSchema,
    text: z.string().min(3).max(1000).describe('Informação nova, só com fatos ditos na conversa'),
  });

  const proposeUpdate = createTool({
    id: 'proposeUpdate',
    description:
      'Prepara uma informação nova para um chamado aberto e encerra a resposta. O funcionário confirma na tela.',
    inputSchema: noteInput,
    execute: ({ message: speech, ticketId, text }) =>
      traced(`preparou a atualização do ${ticketId}`, 'O chamado já existe; atualizar evita duplicar.', async () => {
        const ticket = await tickets.get(ticketId);
        if (!ticket || !isOpen(ticket)) {
          return {
            output: {
              error: 'not_updatable',
              guidance: 'Só chamado aberto do próprio funcionário pode ser atualizado.',
            },
            result: 'O chamado não está aberto ou não é desta pessoa.',
          };
        }
        const draft = await drafts.create({ kind: 'update', ticketId, ticketTitle: ticket.title, text });
        turn.finish(speech, { kind: 'draft', draftId: draft.id });
        return { output: { draftId: draft.id }, result: 'Aguardando sua confirmação.' };
      }),
  });

  const proposeReopen = createTool({
    id: 'proposeReopen',
    description:
      'Prepara a reabertura de um chamado resolvido há até 7 dias e encerra a resposta. O funcionário confirma na tela.',
    inputSchema: noteInput,
    execute: ({ message: speech, ticketId, text }) =>
      traced(`preparou a reabertura do ${ticketId}`, 'O problema voltou dentro do prazo de reabertura.', async () => {
        const ticket = await tickets.get(ticketId);
        if (!ticket || !canReopen(ticket, now())) {
          return {
            output: {
              error: 'not_reopenable',
              guidance: 'Passou de 7 dias ou não é chamado desta pessoa. Abra um chamado novo.',
            },
            result: 'Fora do prazo de 7 dias para reabrir.',
          };
        }
        const draft = await drafts.create({ kind: 'reopen', ticketId, ticketTitle: ticket.title, text });
        turn.finish(speech, { kind: 'draft', draftId: draft.id });
        return { output: { draftId: draft.id }, result: 'Aguardando sua confirmação.' };
      }),
  });

  const transferToAnalyst = createTool({
    id: 'transferToAnalyst',
    description:
      'Passa a conversa a um analista e encerra a resposta. Use quando o funcionário pedir, em caso crítico, em chamado vencido que ele queira tratar ou quando você não tiver segurança.',
    inputSchema: z.object({
      message,
      reason: z.enum(HANDOFF_REASONS),
      summary: z
        .string()
        .min(10)
        .max(600)
        .describe('Resumo para o analista: problema, o que já foi tentado e o que a pessoa espera'),
      confidence: z.number().int().min(0).max(100).describe('Sua segurança sobre o que fazer, de 0 a 100'),
      ticketId: ticketIdSchema.optional(),
    }),
    execute: ({ message: speech, reason: handoffReason, summary, confidence, ticketId }) =>
      traced('chamou um analista', HANDOFF_WHY[handoffReason], () => {
        turn.handoff = buildHandoff({ reason: handoffReason, summary, confidence, ticketId }, now());
        turn.finish(speech, { kind: 'handoff', handoff: turn.handoff });
        return {
          output: { transferred: true },
          result: `Encaminhada para ${turn.handoff.team}, com um resumo do caso.`,
        };
      }),
  });

  return {
    searchHelpCenter,
    listMyTickets,
    getTicket,
    askQuestion,
    proposeTicket,
    proposeUpdate,
    proposeReopen,
    transferToAnalyst,
  };
}

export const HANDOFF_WHY = {
  user_request: 'Você pediu para falar com uma pessoa.',
  critical: 'Caso crítico vai direto para uma pessoa.',
  overdue: 'O chamado passou do prazo.',
  low_confidence: 'Não tenho segurança para decidir sozinho.',
} as const;
