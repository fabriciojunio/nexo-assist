import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import '../styles/app.css';

export const metadata: Metadata = { title: 'Nexo Assist', description: 'Service desk de TI da Nexo' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Página estática não teria o nonce da CSP, que muda a cada requisição.
  await connection();
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
