import { readFileSync } from 'node:fs';
import { DEMO_ARTICLES } from '@nexo/agent';
import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);

const articleSchema = z.strictObject({
  id: text(20),
  title: text(120),
  keywords: z.string().trim().max(300).default(''),
  body: text(1500),
  /** Sistemas em que o artigo vale. Vazio vale para todos. */
  appliesTo: z.array(text(40)).max(20).default([]),
});

const companySchema = z.strictObject({
  name: text(60),
  emailExample: text(120),
  /** Como falar com o suporte sem entrar no sistema. */
  supportContact: text(160),
  articles: z
    .array(articleSchema)
    .max(500)
    .refine((articles) => new Set(articles.map(({ id }) => id)).size === articles.length, 'há artigo com id repetido'),
});

export type Company = z.infer<typeof companySchema> & { isDemo: boolean };

const DEMO: Company = {
  isDemo: true,
  name: 'Nexo',
  emailExample: 'nome.sobrenome@nexo.com.br',
  supportContact: 'Ligue no ramal 4000',
  articles: DEMO_ARTICLES,
};

/** Sem arquivo, a instalação é a demonstração. Com arquivo, nada da demonstração é criado. */
export function readCompany(path: string | undefined): Company {
  if (!path) return DEMO;
  let content: unknown;
  try {
    content = JSON.parse(readFileSync(path, 'utf8'));
  } catch (cause) {
    throw new Error(`Não consegui ler COMPANY_FILE em ${path}. Confira o caminho e se o JSON é válido.`, { cause });
  }
  const result = companySchema.safeParse(content);
  if (result.success) return { ...result.data, isDemo: false };
  const problems = result.error.issues.map(({ path: field, message }) => `${field.join('.') || 'arquivo'}: ${message}`);
  throw new Error(`COMPANY_FILE inválido. ${problems.join('; ')}`);
}
