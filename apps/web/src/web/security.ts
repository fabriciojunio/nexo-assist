type HeaderOptions = { nonce: string; isDev: boolean; https: boolean };

export function securityHeaders({ nonce, isDev, https }: HeaderOptions): Record<string, string> {
  const policy = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? ` 'unsafe-eval'` : ''}`,
    // Em desenvolvimento o Next injeta estilo em linha para recarregar a página ao vivo.
    `style-src 'self' ${isDev ? `'unsafe-inline'` : `'nonce-${nonce}'`}`,
    `img-src 'self' data:`,
    `font-src 'self'`,
    `connect-src 'self'`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ];
  if (https) policy.push('upgrade-insecure-requests');
  return {
    'Content-Security-Policy': policy.join('; '),
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Robots-Tag': 'noindex, nofollow',
    'Cache-Control': 'no-store',
    ...(https ? { 'Strict-Transport-Security': 'max-age=63072000; includeSubDomains' } : {}),
  };
}

/**
 * Requisição que muda estado só vale vinda da própria aplicação. Navegador atual sempre manda
 * `Origin` ou `Sec-Fetch-Site` em POST, o que fecha CSRF sem token no formulário.
 */
export function isTrustedOrigin(method: string, headers: Headers, appOrigin: string): boolean {
  if (method === 'GET' || method === 'HEAD') return true;
  const origin = headers.get('origin');
  if (origin && origin !== 'null') return origin === appOrigin;
  return headers.get('sec-fetch-site') === 'same-origin';
}

const MAX_BODY_BYTES = 16 * 1024;

/** Corpo sem tamanho declarado também é recusado: nenhuma tela manda assim. */
export function bodyTooLarge(method: string, headers: Headers): boolean {
  if (method !== 'POST') return false;
  const size = Number(headers.get('content-length') ?? Number.NaN);
  return !Number.isInteger(size) || size < 0 || size > MAX_BODY_BYTES;
}
