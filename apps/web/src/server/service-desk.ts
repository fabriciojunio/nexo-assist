import {
  buildHandoff,
  ModelUnavailableError,
  runTurn,
  TicketsUnavailableError,
  toTicketView,
  type Card,
  type Draft,
  type Handoff,
  type HelpCenter,
  type HistoryMessage,
  type Step,
  type TurnEvent,
  type TurnResult,
} from '@nexo/agent';
import type { Ticket } from '@nexo/core';
import { RateLimiter, type Database } from '@nexo/database';
import type { Logger } from '@nexo/telemetry';
import {
  MESSAGE_LIMIT,
  type ConsoleConversation,
  type ConversationSummary,
  type ConversationView,
  type Message,
  type SessionUser,
} from '../shared/types.ts';
import type { Conversation, ConversationStore } from './conversations.ts';
import { AppError, notFound } from './errors.ts';
import { readCommand, TALK_TO_ANALYST } from './intents.ts';
import type { Metrics } from './metrics.ts';
import { TicketConflictError, type TicketsClient } from './tickets-client.ts';

const MESSAGES_PER_MINUTE = 10;
const TURN_TIMEOUT_MS = 50_000;
/** Folga sobre o turno mais longo, com as repetições do sistema de chamados. */
const LOCK_MS = 90_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MODEL_DOWN =
  'Não consegui responder agora. Você pode mandar a mensagem de novo ou falar com um analista, sem perder a conversa.';
const TICKETS_DOWN =
  'O sistema de chamados está fora do ar. Seu rascunho está salvo: tente de novo em alguns instantes.';

type Dependencies = {
  company: string;
  database: Database;
  store: ConversationStore;
  tickets: TicketsClient;
  helpCenter: HelpCenter;
  model: Parameters<typeof runTurn>[0]['model'];
  dailyTurns: number;
  metrics: Metrics;
  logger: Logger;
  now?: () => Date;
};
type Context = { user: SessionUser; correlationId: string };
type Emit = (event: TurnEvent) => void;

/** Regras do atendimento: quem pode falar, quando o agent responde e o que é gravado. */
export class ServiceDesk {
  private readonly deps: Dependencies;
  private readonly now: () => Date;
  private readonly perMinute: RateLimiter;

  constructor(dependencies: Dependencies) {
    this.deps = dependencies;
    this.now = dependencies.now ?? (() => new Date());
    this.perMinute = new RateLimiter(dependencies.database, {
      max: MESSAGES_PER_MINUTE,
      windowMs: 60_000,
      now: this.now,
    });
  }

  async current(user: SessionUser): Promise<ConversationView> {
    return this.deps.store.view(await this.deps.store.open(user.id));
  }

  async startOver(user: SessionUser): Promise<ConversationView> {
    const { store } = this.deps;
    const conversation = await store.open(user.id);
    if (conversation.state !== 'agent') {
      throw new AppError(409, 'Um analista está com esta conversa. Espere o atendimento terminar.');
    }
    if ((await store.messages(conversation.id)).length === 0) return store.view(conversation);
    await store.change(conversation, { state: 'resolved', analystId: null, handoff: null });
    return store.view(await store.create(user.id));
  }

  async send(context: Context, text: string, emit: Emit): Promise<ConversationView> {
    const { store } = this.deps;
    const conversation = await store.open(context.user.id);
    const wait = await this.perMinute.retryAfter(context.user.id);
    if (wait > 0) throw new AppError(429, `Muitas mensagens seguidas. Espere ${wait} segundos.`, wait);

    return this.exclusively(conversation.id, async () => {
      if ((await store.view(conversation)).sent >= MESSAGE_LIMIT) {
        throw new AppError(409, `Esta sessão chegou a ${MESSAGE_LIMIT} mensagens. Comece uma nova conversa.`);
      }
      await this.perMinute.hit(context.user.id);
      await store.addMessage(conversation.id, { role: 'employee', author: context.user.name, text });
      if (conversation.state === 'agent') await this.answer(context, conversation, text, emit);
      return this.refreshed(conversation.id);
    });
  }

  async confirm(context: Context, draftId: string): Promise<ConversationView> {
    const conversation = await this.deps.store.open(context.user.id);
    return this.exclusively(conversation.id, async () => {
      await this.write(context, conversation, await this.pendingDraft(conversation.id, draftId));
      return this.refreshed(conversation.id);
    });
  }

  async cancel(context: Context, draftId: string): Promise<ConversationView> {
    const conversation = await this.deps.store.open(context.user.id);
    return this.exclusively(conversation.id, async () => {
      await this.discard(conversation, await this.pendingDraft(conversation.id, draftId));
      return this.refreshed(conversation.id);
    });
  }

  async edit(
    context: Context,
    draftId: string,
    change: { title: string; description: string },
  ): Promise<ConversationView> {
    const { store } = this.deps;
    const conversation = await store.open(context.user.id);
    return this.exclusively(conversation.id, async () => {
      const draft = await this.pendingDraft(conversation.id, draftId);
      const { payload } = draft;
      await store.saveDraft({
        ...draft,
        payload: payload.kind === 'create' ? { ...payload, ...change } : { ...payload, text: change.description },
      });
      return this.refreshed(conversation.id);
    });
  }

  async list(): Promise<ConversationSummary[]> {
    return this.deps.store.summaries();
  }

  async inspect(context: Context, id: string): Promise<ConsoleConversation> {
    const { store, tickets } = this.deps;
    const conversation = await this.require(id);
    await store.markSeen(id);
    const summary = (await store.summaries()).find((item) => item.id === id);
    if (!summary) throw notFound();
    const found = await this.optional(() => tickets.list(this.call(context), conversation.employeeId));
    const now = this.now();
    return {
      ...(await store.view(conversation)),
      employee: summary.employee,
      tickets: found && found.map((ticket) => toTicketView(ticket, now)),
    };
  }

  async assume(context: Context, id: string): Promise<void> {
    const conversation = await this.require(id);
    const { user } = context;
    if (conversation.state === 'resolved') throw new AppError(409, 'Esta conversa já foi encerrada.');
    if (conversation.state === 'with_analyst') {
      if (conversation.analystId === user.id) return;
      throw new AppError(409, `${conversation.analystName ?? 'Outro analista'} já assumiu esta conversa.`);
    }
    await this.move(conversation, 'with_analyst', `${user.name} assumiu · agent pausado`, user.id);
    const ticketId = conversation.handoff?.ticketId;
    if (ticketId) {
      const change = { status: 'in_progress', assignee: user.name, text: 'Atendimento iniciado pelo chat.' } as const;
      await this.optional(() => this.deps.tickets.setStatus(this.call(context), ticketId, change));
    }
  }

  async reply({ user }: Context, id: string, text: string): Promise<void> {
    await this.requireMine(user, id);
    await this.deps.store.addMessage(id, { role: 'analyst', author: user.name, text });
    await this.deps.store.markSeen(id);
  }

  /** Vale também antes de assumir: às vezes basta ler a conversa para ver que o agent resolve. */
  async giveBack({ user }: Context, id: string): Promise<void> {
    const conversation = await this.require(id);
    const target = conversation.state === 'waiting_analyst' ? conversation : await this.requireMine(user, id);
    await this.move(target, 'agent', `${user.name} devolveu a conversa ao agent`, null);
  }

  async close({ user }: Context, id: string): Promise<void> {
    await this.move(await this.requireMine(user, id), 'resolved', `${user.name} encerrou o atendimento`, user.id);
  }

  private async answer(context: Context, conversation: Conversation, text: string, emit: Emit): Promise<void> {
    const { store, metrics, logger } = this.deps;
    const command = readCommand(text);
    const pending = (await store.drafts(conversation.id)).find(({ status }) => status === 'pending');
    if (command === 'analyst') {
      await this.transferByRequest(conversation);
      return;
    }
    if (command === 'confirm' && pending) return this.write(context, conversation, pending);
    if (command === 'cancel' && pending) {
      await this.discard(conversation, pending);
      return;
    }

    const steps: Step[] = [];
    const startedAt = performance.now();
    try {
      const result = await this.think(context, conversation, (event) => {
        if (event.type === 'step') steps.push(event.step);
        emit(event);
      });
      metrics.turnFinished(result.handoff ? 'handoff' : 'answered', performance.now() - startedAt, result.usage);
      await this.saveTurn(conversation, result);
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
      metrics.turnFinished('model_unavailable', performance.now() - startedAt);
      logger.error('model_unavailable', { correlationId: context.correlationId, cause: error.cause ?? error });
      const cards: Card[] = [{ kind: 'options', question: 'Prefere falar com alguém?', options: [TALK_TO_ANALYST] }];
      await store.addMessage(conversation.id, { role: 'agent', text: MODEL_DOWN, cards, steps });
    }
  }

  private async think(context: Context, conversation: Conversation, emit: Emit): Promise<TurnResult> {
    const { company, store, tickets, helpCenter, model, dailyTurns } = this.deps;
    if ((await store.agentReplies(new Date(this.now().getTime() - DAY_MS))) >= dailyTurns) {
      throw new ModelUnavailableError('Teto diário de turnos atingido');
    }
    const call = this.call(context);
    return runTurn({
      company,
      model,
      history: toHistory(await store.messages(conversation.id)),
      employee: context.user,
      now: this.now,
      helpCenter,
      emit,
      signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
      tickets: { list: () => tickets.list(call), get: (id) => tickets.get(call, id) },
      drafts: { create: (payload) => store.createDraft(conversation.id, payload) },
    });
  }

  private async saveTurn(conversation: Conversation, { text, cards, steps, handoff }: TurnResult): Promise<void> {
    const { store } = this.deps;
    // Um analista pode ter assumido enquanto o modelo pensava: a resposta atrasada não entra.
    if (!(await store.addMessage(conversation.id, { role: 'agent', text, cards, steps }, 'agent'))) return;
    if (handoff) await this.transfer(conversation, handoff);
  }

  /** O pedido leva junto o chamado que estava na tela. Se ele venceu, vai direto ao N2 (Anexo A). */
  private async transferByRequest(conversation: Conversation): Promise<void> {
    const { store } = this.deps;
    const messages = await store.messages(conversation.id);
    const card = messages.flatMap(({ cards }) => cards).findLast(({ kind }) => kind === 'ticket');
    const ticket = card?.kind === 'ticket' ? card.ticket : null;
    const said = messages.filter(({ role }) => role === 'employee').map(({ text }) => text);
    const summary = said.slice(-4, -1).join(' · ') || 'Pediu uma pessoa sem contar o problema.';
    const reason = ticket?.overdue ? 'overdue' : 'user_request';
    const handoff = buildHandoff({ reason, summary, ticketId: ticket?.id }, this.now());
    const step: Step = {
      label: 'chamou um analista',
      reason: ticket?.overdue ? `Você pediu uma pessoa, e o ${ticket.id} passou do prazo.` : 'Você pediu uma pessoa.',
      result: `Encaminhado para ${handoff.team}.`,
      status: 'ok',
      ms: 0,
    };
    await store.addMessage(conversation.id, {
      role: 'agent',
      text: 'Certo, já chamei um analista. Ele vai ver esta conversa, então não precisa repetir nada.',
      cards: [{ kind: 'handoff', handoff }],
      steps: [step],
    });
    await this.transfer(conversation, handoff);
  }

  private async transfer(conversation: Conversation, handoff: Handoff): Promise<void> {
    const { store, metrics } = this.deps;
    if (!(await store.change(conversation, { state: 'waiting_analyst', analystId: null, handoff }))) return;
    await store.addMessage(conversation.id, { role: 'system', text: `Transferida para ${handoff.team}` });
    metrics.handoff(handoff.reason);
  }

  /** Único caminho que grava em chamado a pedido do funcionário, e só com rascunho confirmado. */
  private async write(context: Context, conversation: Conversation, draft: Draft): Promise<void> {
    const { store, metrics } = this.deps;
    const startedAt = performance.now();
    const { ticket, label, text } = await this.apply(context, conversation, draft).catch((error: unknown) => {
      if (error instanceof TicketsUnavailableError) throw new AppError(503, TICKETS_DOWN, 5);
      if (error instanceof TicketConflictError) {
        throw new AppError(409, 'Esse chamado mudou desde o rascunho. Me conte de novo o que você precisa.');
      }
      throw error;
    });
    await store.saveDraft({ ...draft, status: 'confirmed', ticketId: ticket.id });
    metrics.draftConfirmed(draft.payload.kind);

    const step: Step = {
      label,
      reason: `Você confirmou o rascunho ${draft.id}.`,
      result: `${ticket.id} gravado no sistema de chamados.`,
      status: 'ok',
      ms: Math.round(performance.now() - startedAt),
    };
    await store.addMessage(conversation.id, {
      role: 'agent',
      text,
      cards: [{ kind: 'ticket', ticket: toTicketView(ticket, this.now()) }],
      steps: [step],
    });
    const current = await this.require(conversation.id);
    const { state, analystId, handoff } = current;
    if (handoff && !handoff.ticketId) {
      await store.change(current, { state, analystId, handoff: { ...handoff, ticketId: ticket.id } });
    }
  }

  private async apply(
    context: Context,
    conversation: Conversation,
    { id, payload }: Draft,
  ): Promise<{ ticket: Ticket; label: string; text: string }> {
    const { tickets } = this.deps;
    const call = this.call(context);
    switch (payload.kind) {
      case 'create': {
        const { type, category, priority, title, description, affected } = payload;
        const content = { type, category, priority, title, description, affected };
        const ticket = await tickets.create(call, content, `${conversation.id}-${id}`);
        return { ticket, label: `criou o ${ticket.id}`, text: `Pronto, abri o ${ticket.id}. Você acompanha por aqui.` };
      }
      case 'update': {
        const ticket = await tickets.addNote(call, payload.ticketId, payload.text);
        return { ticket, label: `atualizou o ${ticket.id}`, text: `Pronto, incluí a informação no ${ticket.id}.` };
      }
      case 'reopen': {
        const ticket = await tickets.reopen(call, payload.ticketId, payload.text);
        return { ticket, label: `reabriu o ${ticket.id}`, text: `Pronto, reabri o ${ticket.id}.` };
      }
    }
  }

  private async discard(conversation: Conversation, draft: Draft): Promise<void> {
    const { store } = this.deps;
    await store.saveDraft({ ...draft, status: 'cancelled' });
    await store.addMessage(conversation.id, {
      role: 'agent',
      text: 'Rascunho descartado. Nada foi gravado. Posso ajudar com mais alguma coisa?',
    });
  }

  private async pendingDraft(conversationId: string, draftId: string): Promise<Draft> {
    const draft = await this.deps.store.findDraft(conversationId, draftId);
    if (!draft) throw notFound();
    if (draft.status !== 'pending') throw new AppError(409, 'Esse rascunho já foi confirmado ou descartado.');
    return draft;
  }

  private async move(
    conversation: Conversation,
    state: Conversation['state'],
    note: string,
    analystId: string | null,
  ): Promise<void> {
    const { store } = this.deps;
    const handoff = state === 'agent' ? null : conversation.handoff;
    if (!(await store.change(conversation, { state, analystId, handoff }))) {
      throw new AppError(409, 'Outra pessoa acabou de mexer nesta conversa. Abra de novo para ver como ficou.');
    }
    await store.addMessage(conversation.id, { role: 'system', text: note });
  }

  private async require(id: string): Promise<Conversation> {
    const conversation = await this.deps.store.find(id);
    if (!conversation) throw notFound();
    return conversation;
  }

  private async requireMine(user: SessionUser, id: string): Promise<Conversation> {
    const conversation = await this.require(id);
    if (conversation.state !== 'with_analyst' || conversation.analystId !== user.id) {
      throw new AppError(409, 'Assuma o atendimento antes.');
    }
    return conversation;
  }

  private async refreshed(id: string): Promise<ConversationView> {
    return this.deps.store.view(await this.require(id));
  }

  private call({ user, correlationId }: Context) {
    return { actor: { id: user.id, role: user.role }, correlationId };
  }

  /** Para o que melhora a tela mas não pode travar o atendimento quando o legado cai. */
  private async optional<T>(action: () => Promise<T>): Promise<T | null> {
    try {
      return await action();
    } catch (error) {
      this.deps.logger.warn('tickets_unavailable', { error });
      return null;
    }
  }

  /** Uma operação por conversa de cada vez: dois cliques em "Confirmar" não viram dois chamados. */
  private async exclusively<T>(id: string, action: () => Promise<T>): Promise<T> {
    const { store } = this.deps;
    if (!(await store.acquire(id, LOCK_MS))) throw new AppError(409, 'Ainda estou respondendo a mensagem anterior.');
    try {
      return await action();
    } finally {
      await store.release(id);
    }
  }
}

const toHistory = (messages: Message[]): HistoryMessage[] =>
  messages.flatMap(({ role, text, cards }) => (role === 'system' ? [] : [{ role, text, cards }]));
