'use client';

import type { Draft, TicketView } from '@nexo/agent';
import { AFFECTED_LABEL, CATEGORY_LABEL, PRIORITY_LABEL, STATUS_LABEL } from '@nexo/core';
import { useEffect, useState, type ReactNode, type SubmitEvent } from 'react';
import { dayAndTime, elapsed, PRIORITY_TONE, shortDate, STATUS_TONE } from '../web/format.ts';
import { Button, Status } from './ui.tsx';

const CARD = 'border-line shadow-card w-full overflow-hidden rounded-2xl border bg-paper';

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-muted text-xs">{label}</dt>
    <dd className="mt-1 text-sm font-medium">{children}</dd>
  </div>
);

export function TicketCard({ ticket }: { ticket: TicketView }) {
  return (
    <article className={`${CARD} p-4`} aria-label={`Chamado ${ticket.id}`}>
      <header className="flex justify-between gap-3 text-xs">
        <span className="text-muted">Chamado · {ticket.id}</span>
        <Status tone={STATUS_TONE[ticket.status]} className="font-medium">
          {STATUS_LABEL[ticket.status]}
        </Status>
      </header>
      <h3 className="mt-2 text-lg font-semibold break-words">{ticket.title}</h3>
      <p className="text-soft mt-1 text-sm break-words whitespace-pre-line">{ticket.description}</p>
      <dl className="border-line mt-4 grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4">
        <Field label="Categoria">{CATEGORY_LABEL[ticket.category]}</Field>
        <Field label="Prioridade">
          <Status tone={PRIORITY_TONE[ticket.priority]} colored={false}>
            {PRIORITY_LABEL[ticket.priority]}
          </Status>
        </Field>
        <Field label="Aberto em">{dayAndTime(ticket.createdAt)}</Field>
        <Field label="Última atualização">
          {ticket.overdue ? (
            <>
              <span className="text-warning">{elapsed(ticket.updatedAt)}</span>
              <span className="text-muted font-normal"> · prazo vencido</span>
            </>
          ) : (
            elapsed(ticket.updatedAt)
          )}
        </Field>
      </dl>
    </article>
  );
}

type ChoiceProps = {
  tickets: TicketView[];
  chosen: string | undefined;
  onChoose?: ((text: string) => void) | undefined;
};

export function TicketChoice({ tickets, chosen, onChoose }: ChoiceProps) {
  return (
    <ul className={CARD} aria-label="Seus chamados">
      {tickets.map((ticket) => {
        const isChosen = ticket.id === chosen;
        return (
          <li key={ticket.id} className="border-line border-b last:border-0">
            <button
              type="button"
              disabled={!onChoose}
              aria-pressed={isChosen}
              onClick={() => onChoose?.(`${ticket.id} · ${ticket.title}`)}
              className="hover:bg-canvas aria-pressed:bg-canvas flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm disabled:opacity-100"
            >
              <span
                aria-hidden
                className={`size-4 shrink-0 rounded-full ${isChosen ? 'border-primary border-[5px]' : 'border-line-strong border'}`}
              />
              <span className="text-muted text-xs">{ticket.id}</span>
              <span className="min-w-40 flex-1 font-medium">{ticket.title}</span>
              <Status tone={STATUS_TONE[ticket.status]} colored={false} className="text-muted text-xs">
                {STATUS_LABEL[ticket.status]}
              </Status>
              <span className="text-muted w-12 text-right text-xs">{shortDate(ticket.createdAt)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const DRAFT_KIND = { create: 'Novo chamado', update: 'Atualização de chamado', reopen: 'Reabertura de chamado' };
const DRAFT_STATUS = {
  pending: { label: 'Aguardando confirmação', tone: 'warning' },
  confirmed: { label: 'Confirmado', tone: 'success' },
  cancelled: { label: 'Descartado', tone: 'neutral' },
} as const;

export type DraftAction = 'confirm' | 'cancel' | 'edit';
type DraftProps = {
  draft: Draft;
  isBusy: boolean;
  onAction?: ((draftId: string, action: DraftAction, body?: unknown) => Promise<boolean>) | undefined;
};

export function DraftCard({ draft, isBusy, onAction }: DraftProps) {
  const [isEditing, setIsEditing] = useState(false);
  const { payload } = draft;
  const isPending = draft.status === 'pending' && onAction !== undefined;
  const title = payload.kind === 'create' ? payload.title : `${payload.ticketId} · ${payload.ticketTitle}`;
  const text = payload.kind === 'create' ? payload.description : payload.text;
  const status = DRAFT_STATUS[draft.status];

  useEffect(() => {
    if (!isPending || isEditing || isBusy) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void onAction(draft.id, 'confirm');
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [isPending, isEditing, isBusy, onAction, draft.id]);

  async function save(event: SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { title: form.get('title') ?? 'sem alteração', description: form.get('description') };
    if (await onAction?.(draft.id, 'edit', body)) setIsEditing(false);
  }

  return (
    <article className={CARD} aria-label={`Rascunho ${draft.id}`}>
      <div className="p-4">
        <header className="flex flex-wrap justify-between gap-2 text-xs">
          <span className="text-muted">
            {DRAFT_KIND[payload.kind]} · Rascunho {draft.id}
          </span>
          <Status tone={status.tone} className="font-medium">
            {status.label}
          </Status>
        </header>
        {isEditing ? (
          <form id={`edit-${draft.id}`} onSubmit={(event) => void save(event)} className="mt-3 flex flex-col gap-3">
            {payload.kind === 'create' && (
              <label className="text-muted flex flex-col gap-1 text-xs">
                Título
                <input
                  name="title"
                  defaultValue={title}
                  minLength={5}
                  maxLength={120}
                  required
                  className="border-line-strong text-text rounded-lg border px-3 py-2 text-sm"
                />
              </label>
            )}
            <label className="text-muted flex flex-col gap-1 text-xs">
              Descrição
              <textarea
                name="description"
                defaultValue={text}
                minLength={10}
                maxLength={2000}
                rows={4}
                required
                className="border-line-strong text-text rounded-lg border px-3 py-2 text-sm"
              />
            </label>
          </form>
        ) : (
          <>
            <h3 className="mt-2 text-lg font-semibold break-words">{title}</h3>
            <p className="text-soft mt-1 text-sm break-words whitespace-pre-line">{text}</p>
          </>
        )}
        {payload.kind === 'create' && (
          <dl className="border-line mt-4 grid gap-4 border-t pt-4 sm:grid-cols-3">
            <Field label="Categoria">{CATEGORY_LABEL[payload.category]}</Field>
            <Field label="Prioridade">
              <Status tone={PRIORITY_TONE[payload.priority]} colored={false}>
                {PRIORITY_LABEL[payload.priority]}
                <span className="text-muted font-normal">· resposta até {dayAndTime(payload.deadline)}</span>
              </Status>
            </Field>
            <Field label="Afetados">{AFFECTED_LABEL[payload.affected]}</Field>
          </dl>
        )}
      </div>
      {isPending && (
        <footer className="bg-canvas flex flex-wrap gap-2 p-2">
          {isEditing ? (
            <>
              <Button type="submit" form={`edit-${draft.id}`} variant="primary" disabled={isBusy}>
                Salvar alteração
              </Button>
              <Button
                variant="quiet"
                onClick={() => {
                  setIsEditing(false);
                }}
              >
                Voltar
              </Button>
            </>
          ) : (
            <>
              <Button variant="primary" disabled={isBusy} onClick={() => void onAction(draft.id, 'confirm')}>
                {isBusy ? 'Aguarde…' : 'Confirmar'}
                <kbd aria-hidden className="bg-primary-hover rounded px-1.5 font-sans text-xs">
                  Ctrl ↵
                </kbd>
              </Button>
              <Button
                disabled={isBusy}
                onClick={() => {
                  setIsEditing(true);
                }}
              >
                Editar
              </Button>
              <Button variant="quiet" disabled={isBusy} onClick={() => void onAction(draft.id, 'cancel')}>
                Cancelar
              </Button>
            </>
          )}
        </footer>
      )}
    </article>
  );
}
