import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PasswordForm } from '../../components/password-form.tsx';
import { requirePageUser } from '../../server/http.ts';
import { runtime } from '../../server/runtime.ts';

export default async function PasswordPage() {
  const user = await requirePageUser();
  if ((await runtime()).company.isDemo) notFound();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col justify-center p-6">
      <h1 className="font-serif text-3xl">Trocar senha</h1>
      <p className="text-muted mt-2 text-sm">Depois da troca, os outros aparelhos saem da sua conta.</p>
      <PasswordForm email={user.email} />
      <Link
        href={user.role === 'analyst' ? '/console' : '/perfil'}
        className="text-primary-text mt-6 text-sm font-semibold"
      >
        Voltar
      </Link>
    </main>
  );
}
