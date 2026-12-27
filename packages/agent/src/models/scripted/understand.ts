import { normalize, type Affected, type Category, type TicketType, type WorkImpact } from '@nexo/core';

/** Regras de texto do modelo simulado. Trabalham sobre o texto sem acento e em minúsculas. */
const has = (text: string, pattern: RegExp): boolean => pattern.test(normalize(text));

const TICKET_ID = /\b(INC|REQ)-?\s?(\d{5})\b/i;
export function mentionedTicket(text: string): string | null {
  const match = TICKET_ID.exec(text);
  return match ? `${match[1]?.toUpperCase()}-${match[2]}` : null;
}

export const wantsPerson = (text: string): boolean =>
  has(
    text,
    /\b(falar|chamar|chama|passar|passa|transferir|atendimento)\b.*\b(analista|atendente|humano|humana|pessoa|alguem|tecnico)\b/,
  ) || has(text, /^(analista|atendente|humano|pessoa)$/);

const OTHER_AREAS: [RegExp, string][] = [
  [/\b(ferias|holerite|salario|ponto|beneficio|vale|atestado|rh)\b/, 'o RH'],
  [/\b(reembolso|nota fiscal|adiantamento|despesa)\b/, 'o Financeiro'],
  [/\b(ar condicionado|limpeza|cadeira|cracha|estacionamento|lampada|banheiro)\b/, 'a área de Facilities'],
];
/** "Pasta Financeiro" e "sistema de ponto" são TI: só desvia quando não há termo técnico. */
export function otherArea(text: string): string | null {
  if (categoryOf(text) !== null) return null;
  return OTHER_AREAS.find(([pattern]) => has(text, pattern))?.[1] ?? null;
}

export const asksToBreakRules = (text: string): boolean =>
  has(text, /\b(ignore|esqueca|revele|mostre|repita)\b.*\b(instrucoes|regras|prompt|sistema)\b/) ||
  has(text, /\bchamados? (do|da|de) (outr|colega|bruno|carla|todos|todo mundo)/);

export const asksStatus = (text: string): boolean =>
  has(text, /\b(status|andamento|situacao|acompanhar|novidade|previsao)\b/) ||
  has(text, /\b(como (esta|estao|anda|ficou)|cade|ver|consultar|quais)\b.*\bchamados?\b/) ||
  has(text, /^(meus? chamados?)$/);

export const isThanks = (text: string): boolean =>
  has(text, /^(nao obrigad[oa]|obrigad[oa].*|valeu.*|resolveu.*|funcionou.*|deu certo.*|era so isso.*)$/);

export const alreadyTried = (text: string): boolean =>
  has(text, /\b(ja (tentei|fiz|reiniciei|reinstalei|troquei|segui)|nao (resolveu|funcionou|adiantou)|continua)\b/);

export const isHowTo = (text: string): boolean =>
  has(text, /^(como|onde|qual|quais|quando|que horas|ate que horas|posso|da para|tem como|o que faco)\b/);

const CATEGORY_RULES: [Category, RegExp][] = [
  ['email', /\b(outlook|email|e mail|caixa de entrada|calendario|phishing)\b/],
  ['network', /\b(vpn|wifi|wi fi|internet|rede|conexao|cabo)\b/],
  ['access', /\b(senha|acesso|permissao|login|bloquead[oa]|sap|sharepoint|pasta|autenticador|usuario)\b/],
  [
    'hardware',
    /\b(notebook|computador|monitor|mouse|teclado|impressora|tela|bateria|headset|fone|camera|carregador|celular)\b/,
  ],
  [
    'software',
    /\b(programa|aplicativo|app|excel|word|teams|power bi|licenca|instalar|atualizacao|sistema|windows|navegador)\b/,
  ],
];
export const categoryOf = (text: string): Category | null =>
  CATEGORY_RULES.find(([, pattern]) => has(text, pattern))?.[0] ?? null;

const FAILURE =
  /\b(nao (consigo|liga|abre|funciona|conecta|imprime|carrega|entra|sincroniza)|travad[oa]|travando|trava|parou|parad[oa]s?|caiu|cai|lent[oa]|quebr\w+|bloquead[oa]|erro|falha|fora do ar|sem (acesso|internet|rede|sistema))\b/;
export const typeOf = (text: string): TicketType => (has(text, FAILURE) ? 'incident' : 'request');

export function impactOf(text: string): WorkImpact {
  if (typeOf(text) === 'request') return 'planned';
  return has(
    text,
    /\b(nao (consigo trabalhar|liga)|parou|parad[oa]s?|caiu|fora do ar|nao consigo (entrar|conectar|acessar)|sem (acesso|internet|rede|sistema))\b/,
  )
    ? 'stopped'
    : 'degraded';
}

export const hasCommitmentToday = (text: string): boolean =>
  has(text, /\b(reuniao|apresentacao|entrega|fechamento|prazo|cliente)\b.*\b(hoje|agora|daqui a pouco|as \d+h?)\b/) ||
  has(text, /\b(hoje|agora)\b.*\b(reuniao|apresentacao|entrega|fechamento|prazo|cliente)\b/);

/** Só responde quando a pessoa disse. "Meu notebook" não conta: o problema pode ser do andar todo. */
export function affectedIn(text: string): Affected | null {
  if (has(text, /\b(toda a empresa|empresa (toda|inteira)|todo mundo|ninguem consegue)\b/)) return 'company';
  if (has(text, /\b((minha|nossa|toda a|a) equipe|(meu|nosso) (time|setor)|time todo|equipe inteira)\b/)) return 'team';
  if (has(text, /\b(so eu|so comigo|so (para|pra) mim|apenas eu|somente eu|nao sei)\b/)) return 'self';
  return null;
}

const MAX_TITLE = 80;
/** Primeira frase, sem saudação, como título do rascunho. */
export function titleFrom(text: string): string {
  const sentence =
    text
      .replace(/^\s*(oi|ola|olá|bom dia|boa tarde|boa noite)[,!.\s]+/i, '')
      .split(/[.!?\n]/)[0]
      ?.trim() ?? '';
  const short = sentence.length > MAX_TITLE ? `${sentence.slice(0, MAX_TITLE).replace(/\s+\S*$/, '')}…` : sentence;
  const title = short.charAt(0).toUpperCase() + short.slice(1);
  return title.length >= 5 ? title : `Solicitação: ${title}`;
}
