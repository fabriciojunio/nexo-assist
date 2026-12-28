'use client';

import { useState, type SubmitEvent } from 'react';
import { messageOf, postJson } from '../web/client.ts';
import { Button, Notice } from './ui.tsx';

const FIELDS = [
  { name: 'current', label: 'Senha atual', autoComplete: 'current-password', minLength: 1 },
  { name: 'next', label: 'Senha nova (12 caracteres ou mais)', autoComplete: 'new-password', minLength: 12 },
  { name: 'repeat', label: 'Repita a senha nova', autoComplete: 'new-password', minLength: 12 },
] as const;

export function PasswordForm({ email }: { email: string }) {
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const { current, next, repeat } = Object.fromEntries(new FormData(form));
    setIsDone(false);
    if (next !== repeat) {
      setError('As duas senhas novas estão diferentes.');
      return;
    }
    setError(null);
    setIsSending(true);
    try {
      await postJson('/api/session/password', { current, next });
      form.reset();
      setIsDone(true);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <form method="post" onSubmit={(event) => void submit(event)} className="mt-6 flex flex-col gap-4">
      {error && <Notice>{error}</Notice>}
      {isDone && (
        <p role="status" className="bg-success-subtle text-success rounded-lg px-4 py-3 text-sm font-medium">
          Senha trocada.
        </p>
      )}
      {/* Ajuda o gerenciador de senhas a atualizar a conta certa. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      {FIELDS.map(({ name, label, autoComplete, minLength }) => (
        <label key={name} className="flex flex-col gap-2 text-sm font-medium">
          {label}
          <input
            name={name}
            type="password"
            autoComplete={autoComplete}
            minLength={minLength}
            maxLength={200}
            required
            className="border-line-strong focus:border-primary focus:ring-primary h-11 rounded-lg border px-3.5 font-normal outline-none focus:ring-1"
          />
        </label>
      ))}
      <Button type="submit" variant="primary" disabled={isSending} className="h-11 text-base">
        {isSending ? 'Trocando…' : 'Trocar senha'}
      </Button>
    </form>
  );
}
