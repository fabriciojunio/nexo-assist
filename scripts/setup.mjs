import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) {
  console.log('O .env já existe e não foi alterado.');
} else {
  const secret = () => randomBytes(32).toString('hex');
  const content = readFileSync('.env.example', 'utf8').replace(
    /^(TICKETS_SERVICE_TOKEN|METRICS_TOKEN)=$/gm,
    (_, name) => `${name}=${secret()}`,
  );
  writeFileSync('.env', content, { mode: 0o600 });
  console.log('Criei o .env com segredos novos. Agora: npm run dev');
}
