import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { openDatabase, reservePurpose } from '@nexo/database';
import { Accounts, newAccountSchema } from '../apps/web/src/server/accounts.ts';
import { CHAT_SCHEMA } from '../apps/web/src/server/database.ts';

/** Contas de uma empresa, pela linha de comando de quem administra o servidor. */
const HELP = `Uso: npm run contas -- <comando>

  listar
  adicionar --email <e-mail> --nome <nome> --area <área> --sistema <Windows 11> --papel <funcionario|analista>
  senha --email <e-mail>       gera outra senha provisória e encerra as sessões
  bloquear --email <e-mail>    impede a entrada e encerra as sessões, sem apagar o histórico
`;
const ROLES: Record<string, string> = { funcionario: 'employee', analista: 'analyst' };

const print = (text: string): void => void process.stdout.write(`${text}\n`);
const option = { type: 'string', default: '' } as const;

async function main(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { email: option, nome: option, area: option, sistema: option, papel: option },
  });
  const [command] = positionals;
  if (!command) {
    print(HELP);
    return;
  }
  if (!process.env.COMPANY_FILE) throw new Error('Informe COMPANY_FILE no .env. A demonstração já tem as contas dela.');

  const database = await openDatabase(
    process.env.DATABASE_URL?.trim() ? process.env.DATABASE_URL : (process.env.WEB_DB ?? './data/nexo.db'),
    CHAT_SCHEMA,
  );
  try {
    await reservePurpose(database, false, new Date());
    const accounts = new Accounts(database);
    const email = values.email.trim().toLowerCase();
    const showPassword = (password: string): void => {
      print(`Senha provisória de ${email}: ${password}`);
      print('Ela não aparece de novo. Entregue por um canal seguro e peça para trocar na primeira entrada.');
    };

    switch (command) {
      case 'listar':
        for (const { name, email: address, role, department, blocked } of await accounts.list()) {
          const kind = role === 'analyst' ? 'analista' : 'funcionário';
          print(`${name} <${address}> · ${department} · ${kind}${blocked ? ' · bloqueada' : ''}`);
        }
        return;
      case 'adicionar': {
        const account = newAccountSchema.safeParse({
          email,
          name: values.nome,
          department: values.area,
          operatingSystem: values.sistema,
          role: ROLES[values.papel],
        });
        if (!account.success) throw new Error(`Confira os dados da conta.\n\n${HELP}`);
        showPassword(await accounts.create(account.data));
        return;
      }
      case 'senha':
        showPassword(await accounts.resetPassword(email));
        return;
      case 'bloquear':
        await accounts.block(email);
        print(`Conta ${email} bloqueada.`);
        return;
      default:
        throw new Error(`Comando desconhecido: ${command}.\n\n${HELP}`);
    }
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
