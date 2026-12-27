import { expect, test } from '@playwright/test';
import { say, signIn } from './support.ts';

test('abre chamado só depois da confirmação e mostra por que decidiu', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await signIn(page, 'ana.souza@nexo.com.br');
  await page.screenshot({ path: 'test-results/telas/chat-inicio.png' });

  await say(page, 'Meu notebook não conecta na VPN desde ontem. Aparece o erro 809. Tenho reunião com cliente hoje');
  await expect(page.getByText('Quem está sendo afetado?')).toBeVisible();
  await page.getByRole('button', { name: 'Só eu' }).click();

  const draft = page.getByRole('article', { name: /^Rascunho/ });
  await expect(draft).toContainText('Aguardando confirmação');
  await expect(draft).toContainText('Alta');
  await page.getByText('por quê').first().click();
  await expect(page.getByText('Por quê:').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/telas/chat-rascunho.png' });

  await draft.getByRole('button', { name: 'Editar' }).click();
  await draft.getByLabel('Título').fill('VPN não conecta no notebook, erro 809');
  await draft.getByRole('button', { name: 'Salvar alteração' }).click();
  await draft.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('article', { name: /^Chamado INC-/ })).toContainText('VPN não conecta no notebook');
  await expect(draft).toContainText('Confirmado');

  await page.reload();
  await expect(draft).toContainText('Confirmado');
  expect(problems).toEqual([]);
});

test('consulta, avisa que venceu e passa para um analista, que atende e devolve', async ({ page, browser }) => {
  await signIn(page, 'ana.souza@nexo.com.br');
  await page.getByRole('button', { name: 'Nova conversa' }).click();
  await say(page, 'Qual o status do meu chamado?');
  await page.getByRole('button', { name: /INC-20311/ }).click();
  await expect(page.getByText('· prazo vencido')).toBeVisible();
  await page.screenshot({ path: 'test-results/telas/chat-consulta.png' });
  await page.getByRole('button', { name: 'Falar com um analista' }).click();
  await expect(page.getByText('Aguardando analista').first()).toBeVisible();

  const console_ = await browser.newPage();
  await signIn(console_, 'rafael.lima@nexo.com.br');
  await console_.getByRole('button', { name: /Para você/ }).click();
  await console_.getByRole('button', { name: /Ana Souza/ }).click();
  await expect(console_.getByRole('heading', { name: 'Chamados de Ana' })).toBeVisible();
  await console_.screenshot({ path: 'test-results/telas/console-aguardando.png' });
  await console_.getByRole('button', { name: 'Assumir atendimento' }).click();
  await console_.getByLabel('Resposta', { exact: true }).fill('Oi, Ana. Sou o Rafael, vou acessar seu notebook agora.');
  await console_.getByRole('button', { name: 'Enviar resposta' }).click();
  await expect(page.getByText('Sou o Rafael')).toBeVisible();
  await expect(page.getByText('Rafael Lima está atendendo')).toBeVisible();

  await say(page, 'Obrigada, pode acessar.');
  await expect(console_.getByText('Obrigada, pode acessar.').first()).toBeVisible();
  await console_.screenshot({ path: 'test-results/telas/console-atendendo.png' });
  await console_.getByRole('button', { name: 'Devolver ao agent' }).click();
  await expect(page.getByText('Assistente online')).toBeVisible();
  await say(page, 'Qual o horário do service desk?');
  await expect(page.getByText('das 8h às 18h').first()).toBeVisible();
});

test('entrada mostra erro claro e o celular não quebra', async ({ page }) => {
  await page.goto('/login');
  await page.screenshot({ path: 'test-results/telas/login.png' });
  await page.getByLabel('E-mail corporativo').fill('ana.souza@nexo.com.br');
  await page.getByLabel('Senha', { exact: true }).fill('errada');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'bruno.costa@nexo.com.br');
  await say(page, 'Como está meu chamado?');
  await expect(page.getByRole('article', { name: /INC-20402/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/telas/celular.png' });
  await page.goto('/perfil');
  await expect(page.getByText('Windows 10')).toBeVisible();
});

test('acesso de teste abre a área certa com um clique', async ({ page }) => {
  await page.goto('/login');
  await page.screenshot({ path: 'test-results/telas/entrada.png' });
  await page.getByRole('button', { name: /Rafael Lima/ }).click();
  await page.waitForURL('**/console');
});
