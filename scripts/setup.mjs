import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const secret = () => randomBytes(32).toString('hex');
const content = readFileSync('.env.example', 'utf8').replace(
  /^(TICKETS_SERVICE_TOKEN|METRICS_TOKEN)=$/gm,
  (_, name) => `${name}=${secret()}`,
);

try {
  // "wx" recusa arquivo que já existe, em um passo só: nada de conferir antes e gravar depois.
  writeFileSync('.env', content, { mode: 0o600, flag: 'wx' });
  console.log('Criei o .env com segredos novos. Agora: npm run dev');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('O .env já existe e não foi alterado.');
}
