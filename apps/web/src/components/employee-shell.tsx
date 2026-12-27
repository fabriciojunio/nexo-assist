import { ChevronRight, MessageSquare, User } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { SessionUser } from '../shared/types.ts';
import { SignOut } from './sign-out.tsx';
import { Avatar, Logo } from './ui.tsx';

const LINKS = [
  { href: '/', label: 'Atendimento', Icon: MessageSquare },
  { href: '/perfil', label: 'Meu perfil', Icon: User },
];

type Props = { user: SessionUser; current: string; status?: ReactNode; children: ReactNode };

export function EmployeeShell({ user, current, status, children }: Props) {
  const page = LINKS.find(({ href }) => href === current)?.label;
  return (
    <div className="flex h-dvh flex-col md:grid md:grid-cols-[232px_1fr]">
      <aside className="border-line flex items-center gap-2 border-b p-3 md:flex-col md:items-stretch md:border-r md:border-b-0 md:p-4">
        <div className="flex items-center gap-2 px-2 md:mb-4">
          <Logo className="size-5" />
          <span className="hidden font-semibold sm:inline">Nexo Assist</span>
        </div>
        <nav aria-label="Principal" className="flex flex-1 gap-1 md:flex-col">
          {LINKS.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={href === current ? 'page' : undefined}
              className="text-soft hover:bg-canvas aria-[current=page]:bg-primary-subtle aria-[current=page]:text-primary-text flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium"
            >
              <Icon aria-hidden className="size-4" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="md:border-line flex flex-col gap-3 md:border-t md:pt-4">
          <div className="hidden items-center gap-3 md:flex">
            <Avatar name={user.name} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="text-muted truncate text-xs">{user.email}</p>
            </div>
          </div>
          <SignOut />
        </div>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="border-line flex h-16 shrink-0 items-center justify-between gap-3 border-b px-4 md:px-8">
          <h1 className="text-muted flex items-center gap-2 text-sm">
            <span className="hidden sm:inline">Service desk de TI</span>
            <ChevronRight aria-hidden className="hidden size-3.5 sm:inline" />
            <span className="text-text font-semibold">{page}</span>
          </h1>
          {status}
        </header>
        {children}
      </div>
    </div>
  );
}
