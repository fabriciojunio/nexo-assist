'use client';

import { LogOut } from 'lucide-react';
import { postJson } from '../web/client.ts';

export const SignOut = ({ iconOnly = false }: { iconOnly?: boolean }) => (
  <button
    type="button"
    title="Sair"
    className="text-soft hover:text-text inline-flex items-center gap-2 text-sm"
    onClick={() => {
      void postJson('/api/session/end').finally(() => {
        window.location.assign('/login');
      });
    }}
  >
    <LogOut aria-hidden className="size-4" />
    <span className={iconOnly ? 'sr-only' : ''}>Sair</span>
  </button>
);
