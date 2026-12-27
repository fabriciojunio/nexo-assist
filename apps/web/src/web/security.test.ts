import { describe, expect, it } from 'vitest';
import { bodyTooLarge, isTrustedOrigin, needsLogin, securityHeaders, sessionCookieName } from './security.ts';

const APP = 'http://localhost:3000';
const headers = (values: Record<string, string>) => new Headers(values);

describe('origem', () => {
  it.each([
    ['própria origem', { origin: APP }, true],
    ['outro site', { origin: 'https://mal.example' }, false],
    ['origem nula, mesma página', { origin: 'null', 'sec-fetch-site': 'same-origin' }, true],
    ['origem nula, outro site', { origin: 'null', 'sec-fetch-site': 'cross-site' }, false],
    ['sem cabeçalho nenhum', {}, false],
  ])('%s', (_, values, expected) => {
    expect(isTrustedOrigin('POST', headers(values), APP)).toBe(expected);
  });

  it('não barra leitura', () => {
    expect(isTrustedOrigin('GET', headers({ origin: 'https://mal.example' }), APP)).toBe(true);
  });
});

it('recusa corpo grande, negativo ou sem tamanho', () => {
  expect(bodyTooLarge('POST', headers({ 'content-length': '200' }))).toBe(false);
  for (const size of ['999999', '-1', 'abc']) {
    expect(bodyTooLarge('POST', headers({ 'content-length': size }))).toBe(true);
  }
  expect(bodyTooLarge('POST', headers({}))).toBe(true);
  expect(bodyTooLarge('GET', headers({}))).toBe(false);
});

it('em produção não libera estilo nem script sem nonce', () => {
  const policy = securityHeaders({ nonce: 'abc', isDev: false, https: true })['Content-Security-Policy'];
  expect(policy).not.toContain('unsafe');
  expect(policy).toContain("'nonce-abc'");
});

it('manda para a entrada só quem pede uma página sem cookie', () => {
  expect(needsLogin('/console', false)).toBe(true);
  expect(needsLogin('/console', true)).toBe(false);
  expect(needsLogin('/login', false)).toBe(false);
  expect(needsLogin('/api/conversation', false)).toBe(false);
});

it('com HTTPS o cookie usa o prefixo que prende ao domínio', () => {
  expect(sessionCookieName('https://nexo.example')).toBe('__Host-nexo_session');
  expect(sessionCookieName('http://localhost:3000')).toBe('nexo_session');
});
