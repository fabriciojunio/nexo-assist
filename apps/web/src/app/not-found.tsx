import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-serif text-3xl">Página não encontrada</h1>
      <Link href="/" className="text-primary-text font-medium underline">
        Voltar ao atendimento
      </Link>
    </main>
  );
}
