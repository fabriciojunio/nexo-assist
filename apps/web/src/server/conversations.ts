import { randomUUID } from 'node:crypto';
import type { Database } from '@nexo/database';
import type { Card, Draft, DraftPayload, DraftStatus, Handoff, Step } from '@nexo/agent';
import type {
  ConversationState,
  ConversationSummary,
  ConversationView,
  Message,
  MessageRole,
} from '../shared/types.ts';

type ConversationRow = {
  id: string;
  employee_id: string;
  state: ConversationState;
  analyst_id: string | null;
  analyst_name: string | null;
  handoff: string | null;
};
type MessageRow = Omit<Message, 'cards' | 'steps' | 'createdAt'> & { cards: string; steps: string; created_at: string };
type DraftRow = { number: number; status: DraftStatus; payload: string; ticket_id: string | null };
type SummaryRow = ConversationRow & {
  name: string;
  department: string;
  last_text: string | null;
  last_role: MessageRole | null;
  updated_at: string;
  unread: number;
};

export type Conversation = {
  id: string;
  employeeId: string;
  state: ConversationState;
  analystId: string | null;
  analystName: string | null;
  handoff: Handoff | null;
};
export type NewMessage = { role: MessageRole; author?: string | null; text: string; cards?: Card[]; steps?: Step[] };

/** O protótipo começa a contagem de rascunhos perto de D-381; o prefixo é só apresentação. */
const DRAFT_OFFSET = 380;
const DRAFT_ID = /^D-(\d{1,9})$/;
const draftNumber = (id: string): number => Number(DRAFT_ID.exec(id)?.[1] ?? 0) - DRAFT_OFFSET;

const toDraft = (row: DraftRow): Draft => ({
  id: `D-${row.number + DRAFT_OFFSET}`,
  status: row.status,
  payload: JSON.parse(row.payload) as DraftPayload,
  ticketId: row.ticket_id,
});
const toHandoff = (value: string | null): Handoff | null => (value ? (JSON.parse(value) as Handoff) : null);

const SELECT_CONVERSATION = `
  SELECT conversations.*, analysts.name AS analyst_name FROM conversations
  LEFT JOIN users AS analysts ON analysts.id = conversations.analyst_id`;

/** Persistência das conversas. Sem regra de negócio: quem decide é o `ServiceDesk`. */
export class ConversationStore {
  private readonly database: Database;
  private readonly now: () => Date;

  constructor(database: Database, now: () => Date = () => new Date()) {
    this.database = database;
    this.now = now;
  }

  async open(employeeId: string): Promise<Conversation> {
    const row = await this.database.get<ConversationRow>(
      `${SELECT_CONVERSATION} WHERE employee_id = ? AND state <> 'resolved' ORDER BY created_at DESC LIMIT 1`,
      employeeId,
    );
    return row ? this.toConversation(row) : this.create(employeeId);
  }

  async create(employeeId: string): Promise<Conversation> {
    const id = randomUUID();
    const at = this.now().toISOString();
    await this.database.run(
      `INSERT INTO conversations (id, employee_id, state, created_at, updated_at) VALUES (?, ?, 'agent', ?, ?)`,
      id,
      employeeId,
      at,
      at,
    );
    return { id, employeeId, state: 'agent', analystId: null, analystName: null, handoff: null };
  }

  async find(id: string): Promise<Conversation | null> {
    const row = await this.database.get<ConversationRow>(`${SELECT_CONVERSATION} WHERE conversations.id = ?`, id);
    return row ? this.toConversation(row) : null;
  }

  /**
   * Troca o estado só se ele ainda for o esperado. Com dois analistas clicando em "Assumir" ao mesmo
   * tempo, o banco deixa um passar e o outro recebe `false`.
   */
  async change(
    { id, state }: Pick<Conversation, 'id' | 'state'>,
    next: Pick<Conversation, 'state' | 'analystId' | 'handoff'>,
  ): Promise<boolean> {
    const changed = await this.database.run(
      'UPDATE conversations SET state = ?, analyst_id = ?, handoff = ?, updated_at = ? WHERE id = ? AND state = ?',
      next.state,
      next.analystId,
      next.handoff ? JSON.stringify(next.handoff) : null,
      this.now().toISOString(),
      id,
      state,
    );
    return changed === 1;
  }

  /** Com `onlyIn`, a mensagem só entra se a conversa ainda estiver naquele estado. */
  async addMessage(conversationId: string, message: NewMessage, onlyIn?: ConversationState): Promise<boolean> {
    const at = this.now().toISOString();
    const { role, author = null, text, cards = [], steps = [] } = message;
    const added = await this.database.run(
      `INSERT INTO messages (conversation_id, role, author, text, cards, steps, created_at)
       SELECT id, ?, ?, ?, ?, ?, ? FROM conversations WHERE id = ? AND state = COALESCE(?, state)`,
      role,
      author,
      text,
      JSON.stringify(cards),
      JSON.stringify(steps),
      at,
      conversationId,
      onlyIn ?? null,
    );
    if (added === 0) return false;
    await this.database.run('UPDATE conversations SET updated_at = ? WHERE id = ?', at, conversationId);
    return true;
  }

  /** Reserva a conversa para uma operação. A reserva vence sozinha se o processo morrer no meio. */
  async acquire(id: string, forMs: number): Promise<boolean> {
    const now = this.now();
    const acquired = await this.database.run(
      'UPDATE conversations SET busy_until = ? WHERE id = ? AND (busy_until IS NULL OR busy_until <= ?)',
      new Date(now.getTime() + forMs).toISOString(),
      id,
      now.toISOString(),
    );
    return acquired === 1;
  }

  async release(id: string): Promise<void> {
    await this.database.run('UPDATE conversations SET busy_until = NULL WHERE id = ?', id);
  }

  /** Quando alguém mexeu em alguma conversa pela última vez. */
  async lastActivity(): Promise<Date> {
    const row = await this.database.get<{ at: string | null }>('SELECT MAX(updated_at) AS at FROM conversations');
    return new Date(row?.at ?? 0);
  }

  async clear(): Promise<void> {
    for (const table of ['drafts', 'messages', 'conversations']) await this.database.run(`DELETE FROM ${table}`);
  }

  async messages(conversationId: string): Promise<Message[]> {
    const rows = await this.database.all<MessageRow>(
      'SELECT * FROM messages WHERE conversation_id = ? ORDER BY id',
      conversationId,
    );
    return rows.map((row) => ({
      id: row.id,
      role: row.role,
      author: row.author,
      text: row.text,
      cards: JSON.parse(row.cards) as Card[],
      steps: JSON.parse(row.steps) as Step[],
      createdAt: row.created_at,
    }));
  }

  /** Respostas do agent desde a data, em todas as conversas: base do teto diário de gasto. */
  async agentReplies(since: Date): Promise<number> {
    const row = await this.database.get<{ total: number }>(
      `SELECT CAST(COUNT(*) AS INTEGER) AS total FROM messages WHERE role = 'agent' AND created_at >= ?`,
      since.toISOString(),
    );
    return row?.total ?? 0;
  }

  /** Um rascunho novo substitui o anterior: só pode haver um esperando confirmação. */
  async createDraft(conversationId: string, payload: DraftPayload): Promise<Draft> {
    await this.database.run(
      `UPDATE drafts SET status = 'cancelled' WHERE conversation_id = ? AND status = 'pending'`,
      conversationId,
    );
    const row = await this.database.get<DraftRow>(
      `INSERT INTO drafts (conversation_id, status, payload) VALUES (?, 'pending', ?) RETURNING *`,
      conversationId,
      JSON.stringify(payload),
    );
    if (!row) throw new Error('O banco não devolveu o rascunho criado');
    return toDraft(row);
  }

  /** Busca sempre junto com a conversa, para rascunho de outra pessoa nunca ser encontrado. */
  async findDraft(conversationId: string, draftId: string): Promise<Draft | null> {
    const row = await this.database.get<DraftRow>(
      'SELECT * FROM drafts WHERE conversation_id = ? AND number = ?',
      conversationId,
      draftNumber(draftId),
    );
    return row ? toDraft(row) : null;
  }

  async drafts(conversationId: string): Promise<Draft[]> {
    const rows = await this.database.all<DraftRow>(
      'SELECT * FROM drafts WHERE conversation_id = ? ORDER BY number',
      conversationId,
    );
    return rows.map(toDraft);
  }

  async saveDraft({ id, status, payload, ticketId }: Draft): Promise<void> {
    await this.database.run(
      'UPDATE drafts SET status = ?, payload = ?, ticket_id = ? WHERE number = ?',
      status,
      JSON.stringify(payload),
      ticketId,
      draftNumber(id),
    );
  }

  async view(conversation: Conversation): Promise<ConversationView> {
    const messages = await this.messages(conversation.id);
    return {
      id: conversation.id,
      state: conversation.state,
      analyst: conversation.analystName,
      handoff: conversation.handoff,
      messages,
      drafts: Object.fromEntries((await this.drafts(conversation.id)).map((draft) => [draft.id, draft])),
      sent: messages.filter(({ role }) => role === 'employee').length,
    };
  }

  async summaries(limit = 100): Promise<ConversationSummary[]> {
    const rows = await this.database.all<SummaryRow>(
      `SELECT conversations.*, employees.name, employees.department, analysts.name AS analyst_name,
           last.text AS last_text, last.role AS last_role,
           (SELECT CAST(COUNT(*) AS INTEGER) FROM messages WHERE conversation_id = conversations.id AND role = 'employee'
              AND id > seen_message_id AND state <> 'resolved') AS unread
         FROM conversations
         JOIN users AS employees ON employees.id = conversations.employee_id
         LEFT JOIN users AS analysts ON analysts.id = conversations.analyst_id
         JOIN messages AS last ON last.id = (
           SELECT MAX(id) FROM messages WHERE conversation_id = conversations.id AND role <> 'system')
         ORDER BY conversations.updated_at DESC LIMIT ?`,
      limit,
    );
    return rows.map((row) => ({
      id: row.id,
      employee: { id: row.employee_id, name: row.name, department: row.department },
      state: row.state,
      analyst: row.analyst_name,
      handoff: toHandoff(row.handoff),
      lastText: row.last_text ?? '',
      lastRole: row.last_role,
      updatedAt: row.updated_at,
      unread: row.unread,
    }));
  }

  async markSeen(id: string): Promise<void> {
    await this.database.run(
      'UPDATE conversations SET seen_message_id = COALESCE((SELECT MAX(id) FROM messages WHERE conversation_id = ?), 0) WHERE id = ?',
      id,
      id,
    );
  }

  private toConversation(row: ConversationRow): Conversation {
    return {
      id: row.id,
      employeeId: row.employee_id,
      state: row.state,
      analystId: row.analyst_id,
      analystName: row.analyst_name,
      handoff: toHandoff(row.handoff),
    };
  }
}
