'use client';

import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { messageOf, postJson } from '../web/client.ts';
import { Button, Notice } from './ui.tsx';

const FIELD =
  'border-line-strong focus-within:border-primary focus-within:ring-primary flex h-11 items-center gap-2.5 rounded-lg border px-3.5 focus-within:ring-1';

export function LoginForm() {
  const [isVisible, setIsVisible] = useState(false);
  const [isForgotten, setIsForgotten] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setIsSending(true);
    setError(null);
    try {
      const { home } = await postJson<{ home: string }>('/api/session', {
        email: form.get('email'),
        password: form.get('password'),
        remember: form.get('remember') === 'on',
      });
      window.location.assign(home);
    } catch (failure) {
      setError(messageOf(failure));
      setIsSending(false);
    }
  }

  return (
    <form method="post" onSubmit={(event) => void submit(event)} className="mt-8 flex flex-col gap-5">
      {error && <Notice>{error}</Notice>}
      <label className="flex flex-col gap-2 text-sm font-medium">
        E-mail corporativo
        <span className={FIELD}>
          <Mail aria-hidden className="text-muted size-4" />
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={120}
            placeholder="nome.sobrenome@nexo.com.br"
            className="min-w-0 flex-1 font-normal outline-none"
          />
        </span>
      </label>
      <div className="flex flex-col gap-2 text-sm">
        <div className="flex justify-between">
          <label htmlFor="password" className="font-medium">
            Senha
          </label>
          <button
            type="button"
            className="text-primary-text font-medium"
            onClick={() => {
              setIsForgotten(true);
            }}
          >
            Esqueci minha senha
          </button>
        </div>
        <span className={FIELD}>
          <Lock aria-hidden className="text-primary size-4" />
          <input
            id="password"
            name="password"
            type={isVisible ? 'text' : 'password'}
            autoComplete="current-password"
            required
            maxLength={200}
            className="min-w-0 flex-1 outline-none"
          />
          <button
            type="button"
            aria-label={isVisible ? 'Esconder senha' : 'Mostrar senha'}
            onClick={() => {
              setIsVisible(!isVisible);
            }}
          >
            {isVisible ? <EyeOff className="text-muted size-4" /> : <Eye className="text-muted size-4" />}
          </button>
        </span>
        {isForgotten && (
          <p role="status" className="text-muted">
            É a mesma senha da rede. Para trocar, ligue no ramal 4000.
          </p>
        )}
      </div>
      <label className="text-soft flex items-center gap-2.5 text-sm">
        <input type="checkbox" name="remember" className="accent-primary size-4" />
        Manter conectado neste computador
      </label>
      <Button type="submit" variant="primary" disabled={isSending} className="h-11 text-base">
        {isSending ? 'Entrando…' : 'Entrar'}
        {!isSending && <ArrowRight aria-hidden className="size-4" />}
      </Button>
    </form>
  );
}
