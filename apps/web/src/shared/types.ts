import type { Card, Draft, Handoff, Step, TicketView } from '@nexo/agent';

export const MESSAGE_LIMIT = 30;
export const MAX_MESSAGE_LENGTH = 2000;

export type ConversationState = 'agent' | 'waiting_analyst' | 'with_analyst' | 'resolved';
export type MessageRole = 'employee' | 'agent' | 'analyst' | 'system';

export type Message = {
  id: number;
  role: MessageRole;
  author: string | null;
  text: string;
  cards: Card[];
  steps: Step[];
  createdAt: string;
};

export type ConversationView = {
  id: string;
  state: ConversationState;
  analyst: string | null;
  handoff: Handoff | null;
  messages: Message[];
  drafts: Record<string, Draft>;
  sent: number;
};

/** Eventos do turno, na ordem em que acontecem. */
export type StreamEvent =
  | { type: 'step'; step: Step }
  | { type: 'text'; delta: string }
  | { type: 'conversation'; conversation: ConversationView }
  | { type: 'error'; message: string };

export type PersonSummary = { id: string; name: string; department: string };

export type ConversationSummary = {
  id: string;
  employee: PersonSummary;
  state: ConversationState;
  analyst: string | null;
  handoff: Handoff | null;
  lastText: string;
  lastRole: MessageRole | null;
  updatedAt: string;
  unread: number;
};

export type ConsoleConversation = ConversationView & {
  employee: PersonSummary;
  /** `null` quando o sistema de chamados não respondeu. */
  tickets: TicketView[] | null;
};

export type SessionUser = PersonSummary & { email: string; role: 'employee' | 'analyst'; operatingSystem: string };
