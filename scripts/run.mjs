import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Sobe o serviço de chamados e o chat juntos. Uso: node scripts/run.mjs dev|start */
const mode = process.argv[2] === 'start' ? 'start' : 'dev';
if (existsSync('.env')) process.loadEnvFile('.env');
else if (!process.env.TICKETS_SERVICE_TOKEN) {
  console.error('Falta o .env. Rode antes: npm run setup');
  process.exit(1);
}

const data = resolve('data');
const env = {
  ...process.env,
  MASTRA_TELEMETRY_DISABLED: 'true',
  NEXT_TELEMETRY_DISABLED: '1',
  TICKETS_DB: process.env.TICKETS_DB ?? resolve(data, 'tickets.db'),
  WEB_DB: process.env.WEB_DB ?? resolve(data, 'nexo.db'),
  // Cada processo roda na própria pasta, então o caminho relativo é resolvido aqui.
  COMPANY_FILE: process.env.COMPANY_FILE ? resolve(process.env.COMPANY_FILE) : '',
};
const port = process.env.PORT ?? '3000';
const next = resolve('node_modules/next/dist/bin/next');
const processes = [
  spawn(process.execPath, ['src/main.ts'], { cwd: 'services/tickets', env, stdio: 'inherit' }),
  spawn(process.execPath, [next, mode, '--port', port], { cwd: 'apps/web', env, stdio: 'inherit' }),
];

const stop = (code = 0) => {
  for (const child of processes) child.kill();
  process.exitCode = code;
};
for (const child of processes) child.on('exit', (code) => stop(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop());
