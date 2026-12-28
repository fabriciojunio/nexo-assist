import Link from 'next/link';
import { EmployeeShell } from '../../components/employee-shell.tsx';
import { Avatar } from '../../components/ui.tsx';
import { requirePageUser } from '../../server/http.ts';
import { runtime } from '../../server/runtime.ts';

export default async function ProfilePage() {
  const user = await requirePageUser('employee');
  const { company } = await runtime();
  const fields = [
    ['Nome', user.name],
    ['E-mail corporativo', user.email],
    ['Área', user.department],
    ['Computador', user.operatingSystem],
  ];
  return (
    <EmployeeShell user={user} current="/perfil">
      <main className="mx-auto w-full max-w-[640px] flex-1 overflow-y-auto p-6 md:py-14">
        <div className="flex items-center gap-4">
          <Avatar name={user.name} size="large" />
          <div>
            <h2 className="font-serif text-3xl">{user.name}</h2>
            <p className="text-muted text-sm">Estes dados vêm do cadastro da empresa.</p>
          </div>
        </div>
        <dl className="border-line shadow-card mt-8 grid gap-6 rounded-2xl border p-6 sm:grid-cols-2">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted text-sm">{label}</dt>
              <dd className="mt-1 font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted mt-6 text-sm">
          O assistente usa a área e o computador para dar a orientação certa. Algo errado? Peça a correção no
          atendimento.
        </p>
        {!company.isDemo && (
          <Link href="/senha" className="text-primary-text mt-4 inline-block text-sm font-semibold">
            Trocar senha
          </Link>
        )}
      </main>
    </EmployeeShell>
  );
}
