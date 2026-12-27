import { describe, expect, it } from 'vitest';
import { correlationId, createLogger, redact, secretsMatch } from './index.ts';

const capture = (level?: string) => {
  const lines: Record<string, unknown>[] = [];
  const write = (line: string) => void lines.push(JSON.parse(line) as Record<string, unknown>);
  return { lines, logger: createLogger({ service: 'teste', level, write }) };
};

describe('log', () => {
  it('escreve uma linha JSON com o contexto do filho', () => {
    const { lines, logger } = capture();
    logger.child({ correlationId: 'abc' }).info('turno', { ms: 12 });
    expect(lines[0]).toMatchObject({ level: 'info', service: 'teste', event: 'turno', correlationId: 'abc', ms: 12 });
  });
  it('respeita o nível mínimo e usa info quando o nível é desconhecido', () => {
    const quiet = capture('warn');
    quiet.logger.info('some');
    quiet.logger.error('fica');
    expect(quiet.lines).toHaveLength(1);
    const fallback = capture('inexistente');
    fallback.logger.debug('some');
    fallback.logger.info('fica');
    expect(fallback.lines).toHaveLength(1);
  });
  it('omite senha, token, e-mail e texto da conversa em qualquer profundidade', () => {
    const clean = redact({ password: 'x', user: { email: 'a@b', token: 't', id: 1 }, items: [{ text: 'oi' }] });
    expect(clean).toEqual({
      password: '[omitido]',
      user: { email: '[omitido]', token: '[omitido]', id: 1 },
      items: [{ text: '[omitido]' }],
    });
  });
  it('não leva a pilha do erro nem objeto fundo demais', () => {
    expect(redact(new Error('caiu'))).toEqual({ name: 'Error', message: 'caiu' });
    expect(redact({ a: { b: { c: { d: { e: 1 } } } } })).toEqual({ a: { b: { c: { d: '[resumido]' } } } });
  });
});

describe('correlação e segredo', () => {
  it('troca id com formato perigoso', () => {
    expect(correlationId('abcdef12-34')).toBe('abcdef12-34');
    expect(correlationId('x\n{"level":"error"}')).toMatch(/^[\w-]{36}$/);
    expect(correlationId(null)).toMatch(/^[\w-]{36}$/);
  });
  it('compara segredos de tamanhos diferentes sem lançar erro', () => {
    expect(secretsMatch('abc', 'abc')).toBe(true);
    expect(secretsMatch('abc', 'abcd')).toBe(false);
  });
});
