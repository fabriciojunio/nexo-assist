import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { runtime } from '../server/runtime.ts';
import '../styles/app.css';

export async function generateMetadata(): Promise<Metadata> {
  // Na compilação ainda não há configuração: o nome da empresa só é lido quando chega uma requisição.
  await connection();
  const { company } = await runtime();
  return { title: 'Nexo Assist', description: `Service desk de TI da ${company.name}` };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Página estática não teria o nonce da CSP, que muda a cada requisição.
  await connection();
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
