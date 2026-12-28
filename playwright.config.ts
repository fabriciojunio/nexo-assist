import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
/** Com E2E_URL, os mesmos cenários conferem uma publicação em vez do build local. */
const published = process.env.E2E_URL;
const TEST_SECRET = 'segredo-so-para-teste-de-ponta-a-ponta';

/** Roda o build de produção, com bancos novos a cada execução e o modelo simulado. */
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1, // Os cenários compartilham o mesmo servidor e as mesmas contas.
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  // No site publicado, a queda simulada dos chamados e as novas tentativas somam alguns segundos.
  expect: { timeout: process.env.E2E_URL ? 15_000 : 5_000 },
  use: {
    baseURL: published ?? `http://localhost:${PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    ...(process.env.CI ? {} : { channel: 'chrome' }),
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  ...(published
    ? {}
    : {
        webServer: {
          command: 'node scripts/run.mjs start',
          url: `http://localhost:${PORT}/ready`,
          timeout: 60_000,
          reuseExistingServer: false,
          env: {
            PORT: String(PORT),
            APP_URL: `http://localhost:${PORT}`,
            TICKETS_PORT: '4100',
            TICKETS_URL: 'http://127.0.0.1:4100',
            TICKETS_DB: ':memory:',
            WEB_DB: ':memory:',
            TICKETS_OUTAGE_RATE: '0',
            TICKETS_SERVICE_TOKEN: TEST_SECRET,
            METRICS_TOKEN: TEST_SECRET,
            DEMO_PASSWORD: 'senha-de-teste',
            DEMO_ACCESS: 'true',
            AGENT_MODEL: 'simulado',
          },
        },
      }),
});
