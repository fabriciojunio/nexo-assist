'use client';

import type { TicketView } from '@nexo/agent';
import { CATEGORY_LABEL, isOpen, PRIORITY_LABEL } from '@nexo/core';
import { ArrowLeftRight, Bot, Hand, Headset, KeyRound, MessageCircle, Search, Send } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MAX_MESSAGE_LENGTH,
  type ConsoleConversation,
  type ConversationSummary,
  type Message,
  type SessionUser,
} from '../shared/types.ts';
import { getJson, messageOf, postJson } from '../web/client.ts';
import {
  dayAndTime,
  firstName,
  PRIORITY_TONE,
  shortDate,
  situation,
  STATUS_TONE,
  ticketStatus,
  time,
} from '../web/format.ts';
import { SignOut } from './sign-out.tsx';
import { Steps } from './steps.tsx';
import { Avatar, Button, Logo, Notice, OnlinePill, Status } from './ui.tsx';

const POLL_MS = 2500;
type Action = 'assume' | 'return' | 'close' | 'reply';
type Filter = { id: string; label: string; matches: (item: ConversationSummary, user: SessionUser) => boolean };

const FILTERS: Filter[] = [
  { id: 'all', label: 'Todas', matches: () => true },
  { id: 'waiting', label: 'Para você', matches: ({ state }) => state === 'waiting_analyst' },
  { id: 'agent', label: 'Com o agent', matches: ({ state }) => state === 'agent' },
  {
    id: 'mine',
    label: 'Minhas',
    matches: ({ state, analyst }, user) => state === 'with_analyst' && analyst === user.name,
  },
];

type Props = { canChangePassword: boolean; user: SessionUser; initial: ConversationSummary[] };

export function AnalystConsole({ user, initial, canChangePassword }: Props) {
  const [items, setItems] = useState(initial);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [opened, setOpened] = useState<ConsoleConversation | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    const [list, conversation] = await Promise.all([
      getJson<ConversationSummary[]>('/api/console/conversations'),
      selectedId ? getJson<ConsoleConversation>(`/api/console/conversations/${selectedId}`) : null,
    ]);
    setItems(list);
    setOpened(conversation);
  }, [selectedId]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let isActive = true;
    const tick = async (): Promise<void> => {
      try {
        await refresh();
        if (isActive) setError(null);
      } catch (failure) {
        if (isActive) setError(messageOf(failure));
      }
      if (isActive) timer = setTimeout(() => void tick(), POLL_MS);
    };
    void tick();
    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, [refresh]);

  async function act(action: Action, body?: unknown): Promise<boolean> {
    if (!selectedId) return false;
    setIsBusy(true);
    setError(null);
    try {
      setOpened(await postJson<ConsoleConversation>(`/api/console/conversations/${selectedId}/${action}`, body));
      return true;
    } catch (failure) {
      setError(messageOf(failure));
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  const current = opened?.id === selectedId ? opened : null;
  return (
    <div className="flex h-dvh flex-col lg:grid lg:grid-cols-[64px_340px_1fr] xl:grid-cols-[64px_376px_1fr_344px]">
      <aside className="bg-canvas border-line flex items-center justify-between border-r px-4 py-2 lg:flex-col lg:py-5">
        <div className="flex items-center gap-4 lg:flex-col">
          <Logo />
          <span className="bg-paper shadow-card relative rounded-xl p-2.5" title="Conversas">
            <MessageCircle aria-hidden className="size-5" />
            <Count value={items.reduce((sum, { unread }) => sum + unread, 0)} className="absolute -top-1 -right-1" />
          </span>
        </div>
        <div className="flex items-center gap-4 lg:flex-col">
          {canChangePassword && (
            <Link href="/senha" title="Trocar senha" className="text-soft hover:text-text">
              <KeyRound aria-hidden className="size-4" />
              <span className="sr-only">Trocar senha</span>
            </Link>
          )}
          <SignOut iconOnly />
          <Avatar name={user.name} />
        </div>
      </aside>
      <ConversationList items={items} user={user} selectedId={selectedId} onSelect={setSelectedId} />
      <main className="bg-chat flex min-h-0 min-w-0 flex-1 flex-col">
        {error && <Notice>{error}</Notice>}
        {current ? (
          <Thread key={current.id} conversation={current} user={user} isBusy={isBusy} onAct={act} />
        ) : (
          <p className="text-muted m-auto p-6 text-center text-sm">
            {selectedId ? 'Abrindo conversa…' : 'Escolha uma conversa para ver o histórico.'}
          </p>
        )}
      </main>
      <aside className="border-line hidden min-h-0 flex-col border-l xl:flex">
        {current && <TicketPanel conversation={current} />}
      </aside>
    </div>
  );
}

const Count = ({ value, className = '' }: { value: number; className?: string }) =>
  value > 0 && (
    <span
      className={`bg-primary text-on-primary inline-flex min-w-5 justify-center rounded-full px-1.5 text-xs font-semibold ${className}`}
    >
      {value}
      <span className="sr-only"> não lidas</span>
    </span>
  );

type ListProps = {
  items: ConversationSummary[];
  user: SessionUser;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

function ConversationList({ items, user, selectedId, onSelect }: ListProps) {
  const [filterId, setFilterId] = useState('all');
  const [search, setSearch] = useState('');
  const filter = FILTERS.find(({ id }) => id === filterId);
  const term = search.trim().toLowerCase();
  const visible = items.filter(
    (item) =>
      filter?.matches(item, user) &&
      `${item.employee.name} ${item.lastText} ${item.handoff?.ticketId ?? ''}`.toLowerCase().includes(term),
  );
  return (
    <section
      aria-label="Conversas"
      className="border-line flex max-h-[42dvh] min-h-0 flex-col gap-3 border-r p-3 lg:max-h-none"
    >
      <header className="flex items-center justify-between px-1">
        <h1 className="text-xl font-semibold">Conversas</h1>
        <OnlinePill>Disponível</OnlinePill>
      </header>
      <label className="bg-canvas flex items-center gap-2.5 rounded-full px-4 py-2 text-sm">
        <Search aria-hidden className="text-muted size-4" />
        <span className="sr-only">Pesquisar</span>
        <input
          type="search"
          value={search}
          placeholder="Pesquisar conversa ou chamado"
          onChange={(event) => {
            setSearch(event.target.value);
          }}
          className="min-w-0 flex-1 outline-none"
        />
      </label>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtros">
        {FILTERS.map(({ id, label, matches }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === filterId}
            onClick={() => {
              setFilterId(id);
            }}
            className="bg-canvas aria-pressed:bg-primary-subtle aria-pressed:text-primary-text rounded-full px-3 py-1 text-xs font-medium"
          >
            {label} {id !== 'all' && items.filter((item) => matches(item, user)).length}
          </button>
        ))}
      </div>
      <ul className="-mx-1 min-h-0 flex-1 overflow-y-auto">
        {visible.length === 0 && (
          <li className="text-muted p-6 text-center text-sm">Nenhuma conversa por aqui agora.</li>
        )}
        {visible.map((item) => (
          <li key={item.id}>
            <ConversationRow
              item={item}
              isSelected={item.id === selectedId}
              onSelect={() => {
                onSelect(item.id);
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

type RowProps = { item: ConversationSummary; isSelected: boolean; onSelect: () => void };

function ConversationRow({ item, isSelected, onSelect }: RowProps) {
  const { label, tone } = situation(item);
  const isUnread = item.unread > 0;
  return (
    <button
      type="button"
      aria-current={isSelected}
      onClick={onSelect}
      className="hover:bg-canvas aria-[current=true]:bg-canvas flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left"
    >
      <Avatar name={item.employee.name} size="large" />
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-2">
          <span className="truncate text-sm font-semibold">{item.employee.name}</span>
          <span className={`text-xs ${isUnread ? 'text-primary-text font-semibold' : 'text-muted'}`}>
            {shortDate(item.updatedAt)}
          </span>
        </span>
        <span className="text-soft mt-0.5 flex justify-between gap-2 text-sm">
          <span className="truncate">
            {item.lastRole === 'agent' && 'Nexo: '}
            {item.lastText}
          </span>
          <Count value={item.unread} />
        </span>
        <Status tone={tone} className="mt-0.5 text-xs">
          {label}
        </Status>
      </span>
    </button>
  );
}

type ThreadProps = {
  conversation: ConsoleConversation;
  user: SessionUser;
  isBusy: boolean;
  onAct: (action: Action, body?: unknown) => Promise<boolean>;
};

function Thread({ conversation, user, isBusy, onAct }: ThreadProps) {
  const { employee, state, messages, handoff, analyst } = conversation;
  const end = useRef<HTMLDivElement>(null);
  const isMine = state === 'with_analyst' && analyst === user.name;
  const name = firstName(employee.name);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const giveBack = (
    <Button disabled={isBusy} onClick={() => void onAct('return')}>
      <Bot aria-hidden className="size-4" />
      Devolver ao agent
    </Button>
  );
  return (
    <>
      <header className="bg-paper border-line flex min-h-16 flex-wrap items-center gap-3 border-b px-5 py-2.5">
        <Avatar name={employee.name} />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{employee.name}</h2>
          <p className="text-muted text-xs">{[employee.department, handoff?.ticketId].filter(Boolean).join(' · ')}</p>
        </div>
        {isMine ? (
          <>
            {giveBack}
            <Button disabled={isBusy} onClick={() => void onAct('close')}>
              Encerrar atendimento
            </Button>
          </>
        ) : (
          <StatePill conversation={conversation} />
        )}
      </header>
      <div className="flex-1 overflow-y-auto px-5 py-6 lg:px-10" aria-live="polite">
        {handoff && (
          <section className="bg-paper border-line mb-6 rounded-xl border p-4 text-sm" aria-label="Resumo do agent">
            <h3 className="font-semibold">Resumo para você</h3>
            <p className="text-soft mt-1 break-words">{handoff.summary}</p>
          </section>
        )}
        <ol className="flex flex-col gap-3">
          {messages.map((message) => (
            <ConsoleMessage key={message.id} message={message} />
          ))}
        </ol>
        <div ref={end} />
      </div>
      <footer className="bg-paper border-line flex flex-col gap-3 border-t p-4">
        {state === 'waiting_analyst' && handoff && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="bg-warning-subtle text-warning rounded-full p-2">
              <Hand aria-hidden className="size-4" />
            </span>
            <p className="flex-1 text-sm">
              <strong className="block font-semibold">{name} espera um atendente</strong>
              <span className="text-muted text-xs">Agent pausado · contato até {dayAndTime(handoff.expectedBy)}</span>
            </p>
            {giveBack}
          </div>
        )}
        {(state === 'waiting_analyst' || state === 'agent') && (
          <Button variant="primary" disabled={isBusy} onClick={() => void onAct('assume')}>
            <Headset aria-hidden className="size-4" />
            Assumir atendimento
          </Button>
        )}
        {state !== 'resolved' && <Reply isEnabled={isMine && !isBusy} name={name} onAct={onAct} />}
        {state === 'resolved' && <p className="text-muted text-center text-sm">Atendimento encerrado.</p>}
      </footer>
    </>
  );
}

function StatePill({ conversation: { state, analyst } }: { conversation: ConsoleConversation }) {
  const [label, tone] = (
    {
      agent: ['Agent atendendo', 'success'],
      waiting_analyst: ['Aguardando atendente', 'warning'],
      with_analyst: [`Com ${analyst ?? 'analista'}`, 'info'],
      resolved: ['Encerrada', 'neutral'],
    } as const
  )[state];
  return (
    <Status tone={tone} className="bg-canvas rounded-full px-3 py-1 text-xs font-semibold">
      {label}
    </Status>
  );
}

function ConsoleMessage({ message }: { message: Message }) {
  const { role, author, text, steps, cards, createdAt } = message;
  if (role === 'system') {
    return (
      <li className="text-muted flex items-center justify-center gap-2 py-2 text-xs">
        <ArrowLeftRight aria-hidden className="size-3.5" />
        {text} · {time(createdAt)}
      </li>
    );
  }
  const isEmployee = role === 'employee';
  const question = cards.find((card) => card.kind === 'options');
  const color = isEmployee ? 'bg-paper' : role === 'agent' ? 'bg-agent-bubble' : 'bg-success-subtle';
  return (
    <li className={`flex max-w-[85%] flex-col gap-1.5 ${isEmployee ? 'self-start' : 'items-end self-end'}`}>
      {!isEmployee && (
        <p className="text-xs font-medium">
          {role === 'agent' ? 'Nexo Assist ' : `${author ?? 'Analista'} `}
          <span className="bg-paper text-primary-text rounded px-1.5 py-0.5 font-semibold">
            {role === 'agent' ? 'IA' : 'Suporte'}
          </span>
        </p>
      )}
      <div className={`${color} shadow-card rounded-xl px-3.5 py-2.5 text-sm leading-relaxed`}>
        <p className="break-words whitespace-pre-wrap">
          {text}
          {question && ` ${question.question}`}
        </p>
        <time dateTime={createdAt} className="text-muted block text-right text-[11px]">
          {time(createdAt)}
        </time>
      </div>
      <Steps steps={steps} align="end" handoff={cards.find((card) => card.kind === 'handoff')?.handoff} />
    </li>
  );
}

type ReplyProps = { isEnabled: boolean; name: string; onAct: ThreadProps['onAct'] };

function Reply({ isEnabled, name, onAct }: ReplyProps) {
  const [text, setText] = useState('');
  return (
    <form
      className="border-line flex items-center gap-2 rounded-xl border p-1.5 pl-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isEnabled || text.trim() === '') return;
        void onAct('reply', { text: text.trim() }).then((wasSent) => {
          if (wasSent) setText('');
        });
      }}
    >
      <input
        value={text}
        disabled={!isEnabled}
        maxLength={MAX_MESSAGE_LENGTH}
        aria-label="Resposta"
        placeholder={isEnabled ? `Responder ${name}…` : 'Assuma o atendimento para responder'}
        onChange={(event) => {
          setText(event.target.value);
        }}
        className="min-w-0 flex-1 text-sm outline-none"
      />
      <Button type="submit" variant="primary" disabled={!isEnabled || text.trim() === ''} aria-label="Enviar resposta">
        <Send aria-hidden className="size-4" />
      </Button>
    </form>
  );
}

const OTHERS_SHOWN = 4;

function TicketPanel({ conversation: { employee, tickets, handoff } }: { conversation: ConsoleConversation }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const name = firstName(employee.name);
  if (!tickets) {
    return (
      <p className="text-muted p-6 text-sm" role="status">
        O sistema de chamados está fora do ar. A lista volta sozinha em instantes.
      </p>
    );
  }
  const linked = tickets.find(({ id }) => id === handoff?.ticketId);
  const others = tickets.filter((ticket) => ticket !== linked);
  const open = tickets.filter(isOpen).length;
  return (
    <>
      <header className="border-line flex h-16 shrink-0 flex-col justify-center border-b px-5">
        <h2 className="font-semibold">Chamados de {name}</h2>
        <p className="text-muted text-xs">
          {open} abertos · {tickets.length - open} encerrados
        </p>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {linked && (
          <section className="mb-7">
            <h3 className="text-muted mb-3 text-xs font-medium">Desta conversa</h3>
            <LinkedTicket ticket={linked} />
          </section>
        )}
        <h3 className="text-muted mb-1 text-xs font-medium">{linked ? 'Outros chamados' : 'Chamados'}</h3>
        <ul>
          {others.slice(0, isExpanded ? undefined : OTHERS_SHOWN).map((ticket) => (
            <li key={ticket.id} className="border-line border-b py-3 last:border-0">
              <Status tone={STATUS_TONE[ticket.status]} colored={false} className="items-baseline text-sm font-medium">
                {ticket.title}
              </Status>
              <p className="text-muted pl-3 text-xs">
                {ticket.id} · {ticketStatus(ticket)}
                {ticket.overdue && <span className="text-warning"> · prazo vencido</span>}
              </p>
            </li>
          ))}
        </ul>
      </div>
      {others.length > OTHERS_SHOWN && (
        <div className="p-4">
          <Button
            className="w-full"
            onClick={() => {
              setIsExpanded(!isExpanded);
            }}
          >
            {isExpanded ? 'Mostrar menos' : `Ver todos os chamados de ${name}`}
          </Button>
        </div>
      )}
    </>
  );
}

const LinkedTicket = ({ ticket }: { ticket: TicketView }) => (
  <article className="bg-canvas border-line rounded-xl border p-4">
    <p className="flex justify-between text-xs">
      <span className="text-muted">{ticket.id}</span>
      <Status tone={STATUS_TONE[ticket.status]}>{ticketStatus(ticket)}</Status>
    </p>
    <h4 className="mt-1.5 font-semibold">{ticket.title}</h4>
    <Status tone={PRIORITY_TONE[ticket.priority]} colored={false} className="text-soft mt-1 text-xs">
      {CATEGORY_LABEL[ticket.category]} · prioridade {PRIORITY_LABEL[ticket.priority].toLowerCase()}
    </Status>
    <p className="text-soft mt-2 text-sm break-words">{ticket.description}</p>
  </article>
);
