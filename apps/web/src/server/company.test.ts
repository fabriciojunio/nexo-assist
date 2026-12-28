import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHelpCenter } from '@nexo/agent';
import { afterAll, describe, expect, it } from 'vitest';
import { readCompany } from './company.ts';

const folder = mkdtempSync(join(tmpdir(), 'nexo-empresa-'));
afterAll(() => {
  rmSync(folder, { recursive: true });
});
const file = (content: unknown): string => {
  const path = join(folder, 'empresa.json');
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
  return path;
};
const article = { id: 'KB-1', title: 'Impressora travada', body: 'Limpe a fila.' };
const company = { name: 'Empresa', emailExample: 'a@empresa.example', supportContact: 'Ramal 1', articles: [article] };

describe('dados da empresa', () => {
  it('sem arquivo, é a demonstração', () => {
    expect(readCompany(undefined)).toMatchObject({ isDemo: true, name: 'Nexo' });
  });

  it('o modelo do repositório é válido e a busca usa só os artigos dele', () => {
    const { isDemo, name, articles } = readCompany('empresa/exemplo.json');
    expect({ isDemo, name }).toEqual({ isDemo: false, name: 'Empresa Exemplo' });
    const found = createHelpCenter(articles).search('esqueci a senha', 'Windows 11');
    expect(found.map(({ id }) => id)).toEqual(['KB-001']);
  });

  it('completa o que é opcional', () => {
    expect(readCompany(file(company)).articles).toEqual([{ ...article, keywords: '', appliesTo: [] }]);
  });

  it.each([
    ['arquivo que não existe', join(folder, 'nada.json'), 'Não consegui ler'],
    ['JSON quebrado', () => file('{'), 'Não consegui ler'],
    ['campo faltando', () => file({ ...company, name: '' }), 'name'],
    ['campo desconhecido', () => file({ ...company, senha: 'x' }), 'inválido'],
    ['artigo repetido', () => file({ ...company, articles: [article, article] }), 'id repetido'],
  ])('recusa %s', (_, path, message) => {
    expect(() => readCompany(typeof path === 'string' ? path : path())).toThrow(message);
  });
});
