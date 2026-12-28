import { redirect } from 'next/navigation';
import { LoginForm } from '../../components/login-form.tsx';
import { Logo } from '../../components/ui.tsx';
import { sessionUser } from '../../server/http.ts';
import { runtime } from '../../server/runtime.ts';
import { demoAccess } from '../../server/seed.ts';

const FACTS = [
  ['30', 'mensagens por sessão'],
  ['4 h', 'úteis para prioridade alta'],
  ['8h às 18h', 'de segunda a sexta'],
];

export default async function LoginPage() {
  const user = await sessionUser();
  if (user) redirect(user.role === 'analyst' ? '/console' : '/');
  const { env, company } = await runtime();
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_640px]">
      <section className="bg-inverse text-on-inverse hidden flex-col justify-between p-14 lg:flex">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="font-semibold">Nexo Assist</span>
          <span className="text-on-inverse-muted text-sm">Service desk de TI da {company.name}</span>
        </div>
        <div className="max-w-xl">
          <h1 className="font-serif text-[56px] leading-none tracking-tight">
            Seu problema de TI, resolvido em uma conversa.
          </h1>
          <p className="text-on-inverse-muted mt-6 max-w-md text-lg leading-relaxed">
            Conte o que aconteceu. O assistente consulta seus chamados, busca na central de ajuda e chama um analista
            quando precisa.
          </p>
          <div aria-hidden className="bg-inverse-raised mt-10 flex max-w-lg flex-col gap-3 rounded-2xl p-5 text-sm">
            <p className="bg-paper text-text self-end rounded-xl rounded-br-sm px-4 py-2.5">
              Meu notebook não conecta na VPN. Erro 809.
            </p>
            <p className="text-on-inverse-muted text-xs">consultou seus chamados · preparou um rascunho</p>
            <p className="bg-inverse max-w-sm rounded-xl rounded-bl-sm px-4 py-2.5">
              Montei um chamado com prioridade alta. Confira antes de eu criar.
            </p>
            <p className="bg-paper text-muted self-start rounded-full px-4 py-1.5">Rede e VPN · Alta · em até 4 h</p>
          </div>
        </div>
        <dl className="flex gap-12">
          {FACTS.map(([value, label]) => (
            <div key={label}>
              <dt className="sr-only">{label}</dt>
              <dd className="font-serif text-2xl">{value}</dd>
              <dd className="text-on-inverse-muted text-sm">{label}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="flex flex-col p-6 sm:p-12">
        <p className="text-muted self-end text-sm">
          Problema para entrar? <span className="text-primary-text font-semibold">{company.supportContact}</span>
        </p>
        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-10">
          <Logo className="mb-6 size-8 lg:hidden" />
          <h2 className="font-serif text-[40px] leading-[1.1] tracking-[-0.8px]">Entrar</h2>
          <p className="text-muted mt-2">
            {company.isDemo
              ? 'Use seu e-mail corporativo e a senha da rede Nexo.'
              : 'Use seu e-mail corporativo e sua senha.'}
          </p>
          <LoginForm
            emailExample={company.emailExample}
            supportContact={company.supportContact}
            demo={env.DEMO_ACCESS ? demoAccess(env.DEMO_PASSWORD) : null}
          />
        </div>
        <footer className="text-muted flex justify-between text-xs">
          <span>{company.name} · Service desk de TI</span>
          {company.isDemo && <span>Dados simulados</span>}
        </footer>
      </section>
    </main>
  );
}
