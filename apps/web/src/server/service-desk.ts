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
import { RateLimiter } from './rate-limit.ts';
import { TicketConflictError, type TicketsClient } from './tickets-client.ts';

const MESSAGES_PER_MINUTE = 10;
const TURN_TIMEOUT_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MODEL_DOWN =
  'Não consegui responder agora. Você pode mandar a mensagem de novo ou falar com um analista, sem perder a conversa.';
const TICKETS_DOWN =
  'O sistema de chamados está fora do ar. Seu rascunho está salvo: tente de novo em alguns instantes.';

type Dependencies = {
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
  /** Uma operação por conversa de cada vez: dois cliques em "Confirmar" não viram dois chamados. */
  private readonly busy = new Set<string>();

  constructor(dependencies: Dependencies) {
    this.deps = dependencies;
    this.now = dependencies.now ?? (() => new Date());
    this.perMinute = new RateLimiter({ max: MESSAGES_PER_MINUTE, windowMs: 60_000, now: () => this.now().getTime() });
  }

  current(user: SessionUser): ConversationView {
    return this.deps.store.view(this.deps.store.open(user.id));
  }

  startOver(user: SessionUser): ConversationView {
    const { store } = this.deps;
    const conversation = store.open(user.id);
    if (conversation.state !== 'agent') {
      throw new AppError(409, 'Um analista está com esta conversa. Espere o atendimento terminar.');
    }
    if (store.messages(conversation.id).length === 0) return store.view(conversation);
    store.change(conversation.id, { state: 'resolved', analystId: null, handoff: null });
    return store.view(store.create(user.id));
  }

  async send(context: Context, text: string, emit: Emit): Promise<ConversationView> {
    const { store } = this.deps;
    const conversation = store.open(context.user.id);
    const wait = this.perMinute.retryAfter(context.user.id);
    if (wait > 0) throw new AppError(429, `Muitas mensagens seguidas. Espere ${wait} segundos.`, wait);

    return this.exclusively(conversation.id, async () => {
      if (store.view(conversation).sent >= MESSAGE_LIMIT) {
        throw new AppError(409, `Esta sessão chegou a ${MESSAGE_LIMIT} mensagens. Comece uma nova conversa.`);
      }
      this.perMinute.hit(context.user.id);
      store.addMessage(conversation.id, { role: 'employee', author: context.user.name, text });
      if (conversation.state === 'agent') await this.answer(context, conversation, text, emit);
      return this.refreshed(conversation.id);
    });
  }

  confirm(context: Context, draftId: string): Promise<ConversationView> {
    const conversation = this.deps.store.open(context.user.id);
    return this.exclusively(conversation.id, async () => {
      await this.write(context, conversation, this.pendingDraft(conversation.id, draftId));
      return this.refreshed(conversation.id);
    });
  }

  cancel(context: Context, draftId: string): Promise<ConversationView> {
    const conversation = this.deps.store.open(context.user.id);
    return this.exclusively(conversation.id, () => {
      this.discard(conversation, this.pendingDraft(conversation.id, draftId));
      return Promise.resolve(this.refreshed(conversation.id));
    });
  }

  edit(context: Context, draftId: string, change: { title: string; description: string }): ConversationView {
    const { store } = this.deps;
    const conversation = store.open(context.user.id);
    const draft = this.pendingDraft(conversation.id, draftId);
    const { payload } = draft;
    store.saveDraft({
      ...draft,
      payload: payload.kind === 'create' ? { ...payload, ...change } : { ...payload, text: change.description },
    });
    return this.refreshed(conversation.id);
  }

  list(): ConversationSummary[] {
    return this.deps.store.summaries();
  }

  async inspect(context: Context, id: string): Promise<ConsoleConversation> {
    const { store, tickets } = this.deps;
    const conversation = this.require(id);
    store.markSeen(id);
    const summary = store.summaries().find((item) => item.id === id);
    if (!summary) throw notFound();
    const found = await this.optional(() => tickets.list(this.call(context), conversation.employeeId));
    const now = this.now();
    return {
      ...store.view(conversation),
      employee: summary.employee,
      tickets: found && found.map((ticket) => toTicketView(ticket, now)),
    };
  }

  async assume(context: Context, id: string): Promise<void> {
    const conversation = this.require(id);
    const { user } = context;
    if (conversation.state === 'resolved') throw new AppError(409, 'Esta conversa já foi encerrada.');
    if (conversation.state === 'with_analyst') {
      if (conversation.analystId === user.id) return;
      throw new AppError(409, `${conversation.analystName ?? 'Outro analista'} já assumiu esta conversa.`);
    }
    this.move(conversation, 'with_analyst', `${user.name} assumiu · agent pausado`, user.id);
    const ticketId = conversation.handoff?.ticketId;
    if (ticketId) {
      const change = { status: 'in_progress', assignee: user.name, text: 'Atendimento iniciado pelo chat.' } as const;
      await this.optional(() => this.deps.tickets.setStatus(this.call(context), ticketId, change));
    }
  }

  reply({ user }: Context, id: string, text: string): void {
    this.requireMine(user, id);
    this.deps.store.addMessage(id, { role: 'analyst', author: user.name, text });
    this.deps.store.markSeen(id);
  }

  /** Vale também antes de assumir: às vezes basta ler a conversa para ver que o agent resolve. */
  giveBack({ user }: Context, id: string): void {
    const conversation = this.require(id);
    const target = conversation.state === 'waiting_analyst' ? conversation : this.requireMine(user, id);
    this.move(target, 'agent', `${user.name} devolveu a conversa ao agent`, null);
  }

  close({ user }: Context, id: string): void {
    this.move(this.requireMine(user, id), 'resolved', `${user.name} encerrou o atendimento`, user.id);
  }

  private async answer(context: Context, conversation: Conversation, text: string, emit: Emit): Promise<void> {
    const { store, metrics, logger } = this.deps;
    const command = readCommand(text);
    const pending = store.drafts(conversation.id).find(({ status }) => status === 'pending');
    if (command === 'analyst') {
      this.transferByRequest(conversation);
      return;
    }
    if (command === 'confirm' && pending) return this.write(context, conversation, pending);
    if (command === 'cancel' && pending) {
      this.discard(conversation, pending);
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
      this.saveTurn(conversation, result);
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
      metrics.turnFinished('model_unavailable', performance.now() - startedAt);
      logger.error('model_unavailable', { correlationId: context.correlationId, cause: error.cause ?? error });
      const cards: Card[] = [{ kind: 'options', question: 'Prefere falar com alguém?', options: [TALK_TO_ANALYST] }];
      store.addMessage(conversation.id, { role: 'agent', text: MODEL_DOWN, cards, steps });
    }
  }

  private think(context: Context, conversation: Conversation, emit: Emit): Promise<TurnResult> {
    const { store, tickets, helpCenter, model, dailyTurns } = this.deps;
    if (store.agentReplies(new Date(this.now().getTime() - DAY_MS)) >= dailyTurns) {
      return Promise.reject(new ModelUnavailableError('Teto diário de turnos atingido'));
    }
    const call = this.call(context);
    return runTurn({
      model,
      history: toHistory(store.messages(conversation.id)),
      employee: context.user,
      now: this.now,
      helpCenter,
      emit,
      signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
      tickets: { list: () => tickets.list(call), get: (id) => tickets.get(call, id) },
      drafts: { create: (payload) => store.createDraft(conversation.id, payload) },
    });
  }

  private saveTurn(conversation: Conversation, { text, cards, steps, handoff }: TurnResult): void {
    const { store } = this.deps;
    // Um analista pode ter assumido enquanto o modelo pensava: a resposta atrasada não entra.
    if (this.require(conversation.id).state !== 'agent') return;
    store.addMessage(conversation.id, { role: 'agent', text, cards, steps });
    if (handoff) this.transfer(conversation, handoff);
  }

  /** O pedido leva junto o chamado que estava na tela. Se ele venceu, vai direto ao N2 (Anexo A). */
  private transferByRequest(conversation: Conversation): void {
    const { store } = this.deps;
    const messages = store.messages(conversation.id);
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
    store.addMessage(conversation.id, {
      role: 'agent',
      text: 'Certo, já chamei um analista. Ele vai ver esta conversa, então não precisa repetir nada.',
      cards: [{ kind: 'handoff', handoff }],
      steps: [step],
    });
    this.transfer(conversation, handoff);
  }

  private transfer(conversation: Conversation, handoff: Handoff): void {
    const { store, metrics } = this.deps;
    store.change(conversation.id, { state: 'waiting_analyst', analystId: null, handoff });
    store.addMessage(conversation.id, { role: 'system', text: `Transferida para ${handoff.team}` });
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
    store.saveDraft({ ...draft, status: 'confirmed', ticketId: ticket.id });
    metrics.draftConfirmed(draft.payload.kind);

    const step: Step = {
      label,
      reason: `Você confirmou o rascunho ${draft.id}.`,
      result: `${ticket.id} gravado no sistema de chamados.`,
      status: 'ok',
      ms: Math.round(performance.now() - startedAt),
    };
    store.addMessage(conversation.id, {
      role: 'agent',
      text,
      cards: [{ kind: 'ticket', ticket: toTicketView(ticket, this.now()) }],
      steps: [step],
    });
    const { state, analystId, handoff } = this.require(conversation.id);
    if (handoff && !handoff.ticketId) {
      store.change(conversation.id, { state, analystId, handoff: { ...handoff, ticketId: ticket.id } });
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

  private discard(conversation: Conversation, draft: Draft): void {
    const { store } = this.deps;
    store.saveDraft({ ...draft, status: 'cancelled' });
    store.addMessage(conversation.id, {
      role: 'agent',
      text: 'Rascunho descartado. Nada foi gravado. Posso ajudar com mais alguma coisa?',
    });
  }

  private pendingDraft(conversationId: string, draftId: string): Draft {
    const draft = this.deps.store.findDraft(conversationId, draftId);
    if (!draft) throw notFound();
    if (draft.status !== 'pending') throw new AppError(409, 'Esse rascunho já foi confirmado ou descartado.');
    return draft;
  }

  private move(conversation: Conversation, state: Conversation['state'], note: string, analystId: string | null): void {
    const { store } = this.deps;
    const handoff = state === 'agent' ? null : conversation.handoff;
    store.change(conversation.id, { state, analystId, handoff });
    store.addMessage(conversation.id, { role: 'system', text: note });
  }

  private require(id: string): Conversation {
    const conversation = this.deps.store.find(id);
    if (!conversation) throw notFound();
    return conversation;
  }

  private requireMine(user: SessionUser, id: string): Conversation {
    const conversation = this.require(id);
    if (conversation.state !== 'with_analyst' || conversation.analystId !== user.id) {
      throw new AppError(409, 'Assuma o atendimento antes.');
    }
    return conversation;
  }

  private refreshed(id: string): ConversationView {
    return this.deps.store.view(this.require(id));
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

  private async exclusively<T>(id: string, action: () => Promise<T>): Promise<T> {
    if (this.busy.has(id)) throw new AppError(409, 'Ainda estou respondendo a mensagem anterior.');
    this.busy.add(id);
    try {
      return await action();
    } finally {
      this.busy.delete(id);
    }
  }
}

const toHistory = (messages: Message[]): HistoryMessage[] =>
  messages.flatMap(({ role, text, cards }) => (role === 'system' ? [] : [{ role, text, cards }]));
