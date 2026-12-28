'use client';

import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { messageOf, postJson } from '../web/client.ts';
import { Button, Notice } from './ui.tsx';

const FIELD =
  'border-line-strong focus-within:border-primary focus-within:ring-primary flex h-11 items-center gap-2.5 rounded-lg border px-3.5 focus-within:ring-1';

type Credentials = { email: string; password: string; remember: boolean };
export type DemoAccess = { password: string; accounts: { email: string; name: string; hint: string }[] };

type Props = { emailExample: string; supportContact: string; demo: DemoAccess | null };

export function LoginForm({ emailExample, supportContact, demo }: Props) {
  const [isVisible, setIsVisible] = useState(false);
  const [isForgotten, setIsForgotten] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn(credentials: Credentials): Promise<void> {
    setIsSending(true);
    setError(null);
    try {
      const { home } = await postJson<{ home: string }>('/api/session', credentials);
      window.location.assign(home);
    } catch (failure) {
      setError(messageOf(failure));
      setIsSending(false);
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (field: string): string => {
      const value = form.get(field);
      return typeof value === 'string' ? value : '';
    };
    void signIn({
      email: text('email'),
      password: text('password'),
      remember: form.get('remember') === 'on',
    });
  }

  return (
    <form method="post" onSubmit={submit} className="mt-8 flex flex-col gap-5">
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
            placeholder={emailExample}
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
            {supportContact} para receber uma senha nova.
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
      {demo && (
        <section aria-labelledby="demo-access" className="border-line border-t pt-5">
          <h3 id="demo-access" className="text-sm font-medium">
            Acesso de teste
          </h3>
          <p className="text-muted mt-1 text-sm">Entre com um clique. As contas e os chamados são simulados.</p>
          <div className="mt-3 flex flex-col gap-2">
            {demo.accounts.map(({ email, name, hint }) => (
              <Button
                key={email}
                disabled={isSending}
                className="justify-between"
                onClick={() => void signIn({ email, password: demo.password, remember: false })}
              >
                {name}
                <span className="text-muted font-normal">{hint}</span>
              </Button>
            ))}
          </div>
        </section>
      )}
    </form>
  );
}
