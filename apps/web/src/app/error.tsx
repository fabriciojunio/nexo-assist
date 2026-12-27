'use client';

import { Button } from '../components/ui.tsx';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-serif text-3xl">Algo deu errado por aqui</h1>
      <p className="text-muted">Sua conversa está salva. Se continuar, ligue no ramal 4000.</p>
      <Button variant="primary" onClick={reset}>
        Tentar de novo
      </Button>
    </main>
  );
}
