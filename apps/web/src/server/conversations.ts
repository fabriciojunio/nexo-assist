import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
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
  private readonly database: DatabaseSync;
  private readonly now: () => Date;

  constructor(database: DatabaseSync, now: () => Date = () => new Date()) {
    this.database = database;
    this.now = now;
  }

  open(employeeId: string): Conversation {
    const row = this.database
      .prepare(`${SELECT_CONVERSATION} WHERE employee_id = ? AND state <> 'resolved' ORDER BY created_at DESC LIMIT 1`)
      .get(employeeId) as ConversationRow | undefined;
    return row ? this.toConversation(row) : this.create(employeeId);
  }

  create(employeeId: string): Conversation {
    const id = randomUUID();
    const at = this.now().toISOString();
    this.database
      .prepare(
        `INSERT INTO conversations (id, employee_id, state, created_at, updated_at) VALUES (?, ?, 'agent', ?, ?)`,
      )
      .run(id, employeeId, at, at);
    return { id, employeeId, state: 'agent', analystId: null, analystName: null, handoff: null };
  }

  find(id: string): Conversation | null {
    const row = this.database.prepare(`${SELECT_CONVERSATION} WHERE conversations.id = ?`).get(id) as
      ConversationRow | undefined;
    return row ? this.toConversation(row) : null;
  }

  change(id: string, change: Pick<Conversation, 'state' | 'analystId' | 'handoff'>): void {
    this.database
      .prepare('UPDATE conversations SET state = ?, analyst_id = ?, handoff = ?, updated_at = ? WHERE id = ?')
      .run(
        change.state,
        change.analystId,
        change.handoff ? JSON.stringify(change.handoff) : null,
        this.now().toISOString(),
        id,
      );
  }

  addMessage(conversationId: string, message: NewMessage): void {
    const at = this.now().toISOString();
    const { role, author = null, text, cards = [], steps = [] } = message;
    this.database
      .prepare(
        'INSERT INTO messages (conversation_id, role, author, text, cards, steps, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(conversationId, role, author, text, JSON.stringify(cards), JSON.stringify(steps), at);
    this.database.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(at, conversationId);
  }

  messages(conversationId: string): Message[] {
    const rows = this.database
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id')
      .all(conversationId) as unknown as MessageRow[];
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
  agentReplies(since: Date): number {
    const row = this.database
      .prepare(`SELECT COUNT(*) AS total FROM messages WHERE role = 'agent' AND created_at >= ?`)
      .get(since.toISOString()) as { total: number };
    return row.total;
  }

  /** Um rascunho novo substitui o anterior: só pode haver um esperando confirmação. */
  createDraft(conversationId: string, payload: DraftPayload): Draft {
    this.database
      .prepare(`UPDATE drafts SET status = 'cancelled' WHERE conversation_id = ? AND status = 'pending'`)
      .run(conversationId);
    const row = this.database
      .prepare(`INSERT INTO drafts (conversation_id, status, payload) VALUES (?, 'pending', ?) RETURNING *`)
      .get(conversationId, JSON.stringify(payload)) as DraftRow;
    return toDraft(row);
  }

  /** Busca sempre junto com a conversa, para rascunho de outra pessoa nunca ser encontrado. */
  findDraft(conversationId: string, draftId: string): Draft | null {
    const row = this.database
      .prepare('SELECT * FROM drafts WHERE conversation_id = ? AND number = ?')
      .get(conversationId, draftNumber(draftId)) as DraftRow | undefined;
    return row ? toDraft(row) : null;
  }

  drafts(conversationId: string): Draft[] {
    const rows = this.database
      .prepare('SELECT * FROM drafts WHERE conversation_id = ? ORDER BY number')
      .all(conversationId) as unknown as DraftRow[];
    return rows.map(toDraft);
  }

  saveDraft({ id, status, payload, ticketId }: Draft): void {
    this.database
      .prepare('UPDATE drafts SET status = ?, payload = ?, ticket_id = ? WHERE number = ?')
      .run(status, JSON.stringify(payload), ticketId, draftNumber(id));
  }

  view(conversation: Conversation): ConversationView {
    const messages = this.messages(conversation.id);
    return {
      id: conversation.id,
      state: conversation.state,
      analyst: conversation.analystName,
      handoff: conversation.handoff,
      messages,
      drafts: Object.fromEntries(this.drafts(conversation.id).map((draft) => [draft.id, draft])),
      sent: messages.filter(({ role }) => role === 'employee').length,
    };
  }

  summaries(limit = 100): ConversationSummary[] {
    const rows = this.database
      .prepare(
        `SELECT conversations.*, employees.name, employees.department, analysts.name AS analyst_name,
           last.text AS last_text, last.role AS last_role,
           (SELECT COUNT(*) FROM messages WHERE conversation_id = conversations.id AND role = 'employee'
              AND id > seen_message_id AND state <> 'resolved') AS unread
         FROM conversations
         JOIN users AS employees ON employees.id = conversations.employee_id
         LEFT JOIN users AS analysts ON analysts.id = conversations.analyst_id
         JOIN messages AS last ON last.id = (
           SELECT MAX(id) FROM messages WHERE conversation_id = conversations.id AND role <> 'system')
         ORDER BY conversations.updated_at DESC LIMIT ?`,
      )
      .all(limit) as unknown as SummaryRow[];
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

  markSeen(id: string): void {
    this.database
      .prepare(
        'UPDATE conversations SET seen_message_id = COALESCE((SELECT MAX(id) FROM messages WHERE conversation_id = ?), 0) WHERE id = ?',
      )
      .run(id, id);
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
