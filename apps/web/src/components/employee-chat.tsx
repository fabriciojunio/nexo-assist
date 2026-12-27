'use client';

import type { Card, Handoff, Step } from '@nexo/agent';
import { ArrowUp, BookOpen, Headset } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  MAX_MESSAGE_LENGTH,
  MESSAGE_LIMIT,
  type ConversationView,
  type Message,
  type SessionUser,
} from '../shared/types.ts';
import { getJson, messageOf, postJson, streamMessage } from '../web/client.ts';
import { dayAndTime } from '../web/format.ts';
import { EmployeeShell } from './employee-shell.tsx';
import { Steps } from './steps.tsx';
import { DraftCard, TicketCard, TicketChoice, type DraftAction } from './ticket-cards.tsx';
import { Button, Notice, OnlinePill, Status } from './ui.tsx';

const POLL_MS = 2500;
const SUGGESTIONS = ['Qual o status do meu chamado?', 'Não consigo conectar na VPN', 'Preciso de acesso a um sistema'];

type Turn = { said: string; steps: Step[]; text: string };
type Props = { user: SessionUser; initial: ConversationView };

export function EmployeeChat({ user, initial }: Props) {
  const [conversation, setConversation] = useState(initial);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const isBusy = turn !== null || isSaving;
  const { state, messages } = conversation;
  const isFull = conversation.sent >= MESSAGE_LIMIT;

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, turn?.text, turn?.steps.length]);

  // Com uma pessoa no atendimento, as mensagens chegam sem o funcionário escrever.
  useEffect(() => {
    if (state === 'agent' || isBusy) return;
    let isActive = true;
    const timer = setInterval(() => {
      getJson<ConversationView>('/api/conversation')
        .then((fresh) => {
          if (isActive) setConversation(fresh);
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => {
      isActive = false;
      clearInterval(timer);
    };
  }, [state, isBusy]);

  const send = async (said: string): Promise<boolean> => {
    setError(null);
    setTurn({ said, steps: [], text: '' });
    try {
      for await (const event of streamMessage(said)) {
        if (event.type === 'conversation') setConversation(event.conversation);
        else if (event.type === 'error') throw new Error(event.message);
        else if (event.type === 'text')
          setTurn((current) => current && { ...current, text: current.text + event.delta });
        else setTurn((current) => current && { ...current, steps: [...current.steps, event.step] });
      }
      return true;
    } catch (failure) {
      setError(messageOf(failure));
      return false;
    } finally {
      setTurn(null);
    }
  };

  const save = useCallback(async (path: string, body?: unknown): Promise<boolean> => {
    setError(null);
    setIsSaving(true);
    try {
      setConversation(await postJson<ConversationView>(path, body));
      return true;
    } catch (failure) {
      setError(messageOf(failure));
      return false;
    } finally {
      setIsSaving(false);
    }
  }, []);
  const actOnDraft = useCallback(
    (id: string, action: DraftAction, body?: unknown) => save(`/api/drafts/${id}/${action}`, body),
    [save],
  );

  return (
    <EmployeeShell user={user} current="/" status={<Presence conversation={conversation} />}>
      <main className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto px-4" aria-live="polite">
          <div className="mx-auto flex min-h-full max-w-[808px] flex-col justify-end gap-6 py-8">
            {messages.length === 0 && !turn && <Welcome name={user.name} onPick={(text) => void send(text)} />}
            {messages.map((message, index) => (
              <Entry
                key={message.id}
                message={message}
                reply={messages[index + 1]?.text}
                conversation={conversation}
                isLast={index === messages.length - 1}
                isBusy={isBusy}
                onSay={(text) => void send(text)}
                onDraft={actOnDraft}
              />
            ))}
            {turn && <LiveTurn turn={turn} isAgent={state === 'agent'} />}
            <div ref={end} />
          </div>
        </div>
        <div className="mx-auto w-full max-w-[840px] px-4 pb-4">
          {error && <Notice>{error}</Notice>}
          <Composer key={conversation.id} isBusy={isBusy} isDisabled={isFull} onSend={send} />
          <div className="text-muted mt-2 flex justify-between text-xs">
            {messages.length > 0 && state === 'agent' ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void save('/api/conversation')}
                className="text-primary-text font-medium"
              >
                Nova conversa
              </button>
            ) : (
              <span />
            )}
            <span>
              {conversation.sent}/{MESSAGE_LIMIT} mensagens nesta sessão
            </span>
          </div>
        </div>
      </main>
    </EmployeeShell>
  );
}

function Presence({ conversation: { state, analyst } }: { conversation: ConversationView }) {
  if (state === 'with_analyst') return <OnlinePill>{analyst} está atendendo</OnlinePill>;
  if (state === 'waiting_analyst') {
    return (
      <Status tone="warning" className="bg-warning-subtle rounded-full px-3 py-1 text-xs font-semibold">
        Aguardando analista
      </Status>
    );
  }
  return <OnlinePill>Assistente online</OnlinePill>;
}

function Welcome({ name, onPick }: { name: string; onPick: (text: string) => void }) {
  return (
    <section className="my-auto">
      <h2 className="font-serif text-4xl tracking-tight">Oi, {name.split(' ')[0]}. O que aconteceu?</h2>
      <p className="text-muted mt-2">Conte com suas palavras. Nada é aberto sem você confirmar.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        {SUGGESTIONS.map((text) => (
          <Button
            key={text}
            onClick={() => {
              onPick(text);
            }}
          >
            {text}
          </Button>
        ))}
      </div>
    </section>
  );
}

const Mine = ({ children }: { children: ReactNode }) => (
  <p className="bg-inverse text-on-inverse max-w-[85%] self-end rounded-2xl rounded-br-sm px-4 py-3 text-sm leading-relaxed break-words whitespace-pre-wrap sm:max-w-[540px]">
    {children}
  </p>
);

const BUBBLE = 'border-line w-fit max-w-[600px] rounded-2xl border px-4 py-3 text-sm leading-relaxed';

type EntryProps = {
  message: Message;
  reply: string | undefined;
  conversation: ConversationView;
  isLast: boolean;
  isBusy: boolean;
  onSay: (text: string) => void;
  onDraft: (id: string, action: DraftAction, body?: unknown) => Promise<boolean>;
};

function Entry({ message, reply, conversation, isLast, isBusy, onSay, onDraft }: EntryProps) {
  const { role, text, cards, steps, author } = message;
  if (role === 'employee') return <Mine>{text}</Mine>;
  if (role === 'system') {
    return <p className="text-muted text-center text-xs">{text}</p>;
  }
  const canReply = isLast && !isBusy && conversation.state === 'agent';
  const handoff = cards.find((card) => card.kind === 'handoff')?.handoff;
  const say = canReply ? onSay : undefined;
  const cardOf = (card: Card): ReactNode => {
    switch (card.kind) {
      case 'options':
        return <Options key="options" card={card} chosen={reply} onChoose={say} />;
      case 'ticket-choice':
        return <TicketChoice key="choice" tickets={card.tickets} chosen={reply?.slice(0, 9)} onChoose={say} />;
      case 'ticket':
        return <TicketCard key={card.ticket.id} ticket={card.ticket} />;
      case 'draft': {
        const draft = conversation.drafts[card.draftId];
        return draft && <DraftCard key={draft.id} draft={draft} isBusy={isBusy} onAction={onDraft} />;
      }
      case 'sources':
        return (
          <p key="sources" className="text-muted flex flex-wrap items-center gap-1.5 text-xs">
            <BookOpen aria-hidden className="size-3.5" />
            Central de ajuda: {card.articles.map(({ title }) => title).join(' · ')}
          </p>
        );
      case 'handoff':
        return <HandoffNote key="handoff" handoff={card.handoff} />;
    }
  };
  // A pergunta com opções fica no próprio balão, como no protótipo.
  const options = cards.filter(({ kind }) => kind === 'options');
  const others = cards.filter(({ kind }) => kind !== 'options');
  return (
    <article className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <p className="text-xs font-semibold">
          {role === 'analyst' ? `${author ?? 'Analista'} · Suporte` : 'Nexo Assist'}
        </p>
        <Steps steps={steps} handoff={handoff} />
      </div>
      <div className={role === 'analyst' ? `${BUBBLE} bg-success-subtle` : BUBBLE}>
        <p className="break-words whitespace-pre-wrap">{text}</p>
        {options.map(cardOf)}
      </div>
      {others.map(cardOf)}
    </article>
  );
}

type OptionsProps = {
  card: Extract<Card, { kind: 'options' }>;
  chosen: string | undefined;
  onChoose: ((text: string) => void) | undefined;
};

const Options = ({ card, chosen, onChoose }: OptionsProps) => (
  <fieldset className="mt-3">
    <legend className="mb-2 font-semibold">{card.question}</legend>
    <div className="flex flex-wrap gap-2">
      {card.options.map((option) => (
        <button
          key={option}
          type="button"
          disabled={!onChoose}
          aria-pressed={option === chosen}
          onClick={() => onChoose?.(option)}
          className="border-line hover:bg-canvas aria-pressed:border-primary aria-pressed:bg-primary-subtle aria-pressed:text-primary-text rounded-lg border px-3 py-1.5 font-medium disabled:opacity-100"
        >
          {option}
        </button>
      ))}
    </div>
  </fieldset>
);

const HandoffNote = ({ handoff }: { handoff: Handoff }) => (
  <p className="border-line bg-canvas flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm">
    <Headset aria-hidden className="text-primary size-4 shrink-0" />
    <span>
      <strong className="font-semibold">{handoff.team}</strong> fala com você até {dayAndTime(handoff.expectedBy)}. Pode
      continuar escrevendo: o analista vê tudo.
    </span>
  </p>
);

function LiveTurn({ turn, isAgent }: { turn: Turn; isAgent: boolean }) {
  return (
    <>
      <Mine>{turn.said}</Mine>
      {isAgent && (
        <article className="flex flex-col items-start gap-2" aria-busy>
          <div className="flex flex-wrap gap-x-3">
            <p className="text-xs font-semibold">Nexo Assist</p>
            <Steps steps={turn.steps} />
          </div>
          <div className={BUBBLE}>
            {turn.text ? (
              <p className="whitespace-pre-wrap">{turn.text}</p>
            ) : (
              <p className="text-muted animate-pulse">Verificando…</p>
            )}
          </div>
        </article>
      )}
    </>
  );
}

type ComposerProps = { isBusy: boolean; isDisabled: boolean; onSend: (text: string) => Promise<boolean> };

function Composer({ isBusy, isDisabled, onSend }: ComposerProps) {
  const [text, setText] = useState('');
  const canSend = !isBusy && !isDisabled && text.trim() !== '';

  async function submit(): Promise<void> {
    if (!canSend) return;
    const said = text.trim();
    setText('');
    // Se falhar, o texto volta para o campo: ninguém escreve duas vezes.
    if (!(await onSend(said))) setText((current) => current || said);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="border-line-strong focus-within:border-primary mt-2 flex items-end gap-2 rounded-xl border p-1.5 pl-4"
    >
      <label className="sr-only" htmlFor="message">
        Mensagem
      </label>
      <textarea
        id="message"
        rows={1}
        value={text}
        maxLength={MAX_MESSAGE_LENGTH}
        disabled={isDisabled}
        placeholder={isDisabled ? 'Limite desta sessão atingido. Comece uma nova conversa.' : 'Escreva para o Nexo…'}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          void submit();
        }}
        className="field-sizing-content max-h-36 min-w-0 flex-1 resize-none self-center text-sm outline-none"
      />
      <Button type="submit" variant="primary" disabled={!canSend}>
        <ArrowUp aria-hidden className="size-4" />
        Enviar
      </Button>
    </form>
  );
}
