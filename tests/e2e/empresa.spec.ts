import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const URL = 'http://localhost:3200';
const PASSWORD = 'uma-senha-nova-e-longa';
test.skip(!!process.env.E2E_URL, 'A publicação é a demonstração, sem dados de empresa.');

/** O mesmo comando que o administrador usa no servidor. Devolve a senha provisória. */
function createAccount(email: string, name: string, role: string): string {
  const output = execFileSync(
    process.execPath,
    [
      ...['scripts/contas.ts', 'adicionar', '--email', email, '--nome', name],
      ...['--area', 'Fiscal', '--sistema', 'Windows 11', '--papel', role],
    ],
    {
      encoding: 'utf8',
      env: { ...process.env, COMPANY_FILE: 'empresa/exemplo.json', WEB_DB: process.env.E2E_COMPANY_DB },
    },
  );
  return /: (\S{16})\s/.exec(output)?.[1] ?? '';
}

test('instalação de empresa: sem nada da demonstração, da conta nova ao chamado', async ({ page, browser }) => {
  await page.goto(`${URL}/login`);
  await expect(page.getByText('Service desk de TI da Empresa Exemplo')).toBeVisible();
  await expect(page.getByText('Acesso de teste')).toHaveCount(0);
  await expect(page.getByText('Dados simulados')).toHaveCount(0);

  const enter = async (target: typeof page, email: string, password: string) => {
    await target.goto(`${URL}/login`);
    await target.getByLabel('E-mail corporativo').fill(email);
    await target.getByLabel('Senha', { exact: true }).fill(password);
    await target.getByRole('button', { name: 'Entrar' }).click();
  };
  await enter(page, 'ana.souza@nexo.com.br', 'demonstracao-nexo');
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();

  const temporary = createAccount('maria@empresa.example', 'Maria Lopes', 'funcionario');
  await enter(page, 'maria@empresa.example', temporary);
  await page.getByRole('link', { name: 'Meu perfil' }).click();
  await page.getByRole('link', { name: 'Trocar senha' }).click();
  await page.getByLabel('Senha atual').fill(temporary);
  await page.getByLabel('Senha nova (12 caracteres ou mais)').fill(PASSWORD);
  await page.getByLabel('Repita a senha nova').fill('outra-senha-diferente');
  await page.getByRole('button', { name: 'Trocar senha' }).click();
  await expect(page.getByText('As duas senhas novas estão diferentes.')).toBeVisible();
  await page.getByLabel('Repita a senha nova').fill(PASSWORD);
  await page.getByRole('button', { name: 'Trocar senha' }).click();
  await expect(page.getByText('Senha trocada.')).toBeVisible();

  await page.goto(URL);
  const message = page.getByRole('textbox');
  await message.fill('Meu notebook não liga desde cedo, só eu fui afetada e estou parada');
  await message.press('Enter');
  await page.getByRole('button', { name: /Confirmar/ }).click();
  await expect(page.getByText(/INC-\d+/).first()).toBeVisible();

  // O console começa vazio: só a conversa de quem escreveu, nenhuma da demonstração.
  const analyst = await browser.newPage();
  await enter(analyst, 'rui@empresa.example', createAccount('rui@empresa.example', 'Rui Prado', 'analista'));
  await expect(analyst.getByText('Maria Lopes').first()).toBeVisible();
  await expect(analyst.getByText('Carla Dias')).toHaveCount(0);
  await expect(analyst.getByRole('link', { name: 'Trocar senha' })).toBeVisible();
  await analyst.close();
});
