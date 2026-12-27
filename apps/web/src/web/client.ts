import type { StreamEvent } from '../shared/types.ts';

const OFFLINE = 'Sem conexão com o servidor. Confira sua internet e tente de novo.';

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, init).catch(() => {
    throw new Error(OFFLINE);
  });
  if (response.ok) return response;
  if (response.status === 401 && path !== '/api/session') window.location.assign('/login');
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(body?.error ?? 'Algo deu errado. Tente de novo.');
}

export const getJson = async <T>(path: string): Promise<T> => (await request(path)).json() as Promise<T>;

export const postJson = async <T>(path: string, body: unknown = {}): Promise<T> =>
  (await post(path, body)).json() as Promise<T>;

const post = (path: string, body: unknown): Promise<Response> =>
  request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Lê a resposta em pedaços: um evento pode chegar partido entre dois blocos da rede. */
export async function* streamMessage(text: string): AsyncGenerator<StreamEvent> {
  const response = await post('/api/conversation/messages', { text });
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';
    for (const event of events) yield JSON.parse(event.replace(/^data: /, '')) as StreamEvent;
  }
}

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : OFFLINE);
