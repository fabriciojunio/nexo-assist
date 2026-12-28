import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHelpCenter, resolveModel, type TurnEvent } from '@nexo/agent';
import { openDatabase, type Database } from '@nexo/database';
import { createLogger } from '@nexo/telemetry';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketRepository, TICKETS_SCHEMA } from '../../../../services/tickets/src/repository.ts';
import { seedTickets } from '../../../../services/tickets/src/seed.ts';
import { createTicketServer } from '../../../../services/tickets/src/server.ts';
import type { ConversationView, SessionUser } from '../shared/types.ts';
import { ConversationStore } from './conversations.ts';
import { CHAT_SCHEMA } from './database.ts';
import { createMetrics } from './metrics.ts';
import { PEOPLE, seedConversations } from './seed.ts';
import { ServiceDesk } from './service-desk.ts';
import { createTicketsClient } from './tickets-client.ts';

const TOKEN = 'token-de-teste-com-mais-de-32-caracteres';
const person = (id: string): SessionUser => PEOPLE.find((item) => item.id === id) as SessionUser;
const as = (id: string) => ({ user: person(id), correlationId: 'teste-0001' });
const last = (view: ConversationView) => view.messages.at(-1);

let server: Server;
let baseUrl: string;
let down: boolean;
let database: Database;
let repository: TicketRepository;
let store: ConversationStore;
let now: Date;
const silent = createLogger({ service: 'teste', write: () => undefined });

beforeEach(async () => {
  now = new Date('2026-12-16T13:00:00Z');
  down = false;
  database = await openDatabase(process.env.TEST_DATABASE_URL ?? ':memory:', CHAT_SCHEMA + TICKETS_SCHEMA);
  for (const table of ['drafts', 'messages', 'conversations', 'sessions', 'hits', 'users']) {
    await database.run(`DELETE FROM ${table}`);
  }
  repository = new TicketRepository(database);
  await repository.reset(seedTickets(now));
  server = createTicketServer({ repository, serviceToken: TOKEN, isDown: () => down, logger: silent, now: () => now });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  for (const { id, email, name, department, operatingSystem, role } of PEOPLE) {
    const values = [id, email, name, department, operatingSystem, role, 'sem-senha'];
    await database.run('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?)', ...values);
  }
  store = new ConversationStore(database, () => now);
});
afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  await database.close();
});

function desk(options: { model?: string; dailyTurns?: number } = {}): ServiceDesk {
  const { model = 'simulado', dailyTurns = 100 } = options;
  const metrics = createMetrics();
  return new ServiceDesk({
    company: 'Nexo',
    database,
    store,
    metrics,
    dailyTurns,
    logger: silent,
    now: () => now,
    helpCenter: createHelpCenter(),
    model: resolveModel({ name: model, url: 'http://127.0.0.1:9/v1', apiKey: 'local' }),
    tickets: createTicketsClient({ baseUrl, token: TOKEN, retryDelaysMs: [5, 5], onRetry: metrics.ticketsRetry }),
  });
}

async function say(service: ServiceDesk, text: string, who = 'ana'): Promise<ConversationView> {
  now = new Date(now.getTime() + 15_000);
  return service.send(as(who), text, () => undefined);
}

async function withDraft(service: ServiceDesk): Promise<string> {
  await say(service, 'Minha câmera parou e tenho reunião com cliente hoje');
  const view = await say(service, 'Só eu');
  return Object.keys(view.drafts)[0] as string;
}

describe('gravar só com confirmação', () => {
  it('não cria nada enquanto o rascunho não é confirmado', async () => {
    await withDraft(desk());
    expect(await repository.listByRequester('ana')).toHaveLength(5);
  });

  it('cria um chamado só, mesmo com dois cliques em Confirmar', async () => {
    const service = desk();
    const draft = await withDraft(service);
    const clicks = await Promise.allSettled([service.confirm(as('ana'), draft), service.confirm(as('ana'), draft)]);
    expect(clicks.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    await expect(service.confirm(as('ana'), draft)).rejects.toMatchObject({ status: 409 });
    expect(await repository.listByRequester('ana')).toHaveLength(6);
  });

  it('aceita "confirmo" escrito e usa o texto editado', async () => {
    const service = desk();
    const draft = await withDraft(service);
    await service.edit(as('ana'), draft, {
      title: 'Câmera do notebook sem imagem',
      description: 'Tela preta no Teams.',
    });
    const view = await say(service, 'Sim, pode abrir');
    expect(view.drafts[draft]).toMatchObject({ status: 'confirmed' });
    expect(last(view)?.cards[0]).toMatchObject({ kind: 'ticket', ticket: { title: 'Câmera do notebook sem imagem' } });
  });

  it('descarta quando a pessoa cancela', async () => {
    const service = desk();
    const draft = await withDraft(service);
    const view = await service.cancel(as('ana'), draft);
    expect(view.drafts[draft]?.status).toBe('cancelled');
    expect(await repository.listByRequester('ana')).toHaveLength(5);
  });

  it('atualiza e reabre pelos mesmos rascunhos confirmados', async () => {
    const service = desk();
    await say(service, 'Meu notebook continua lento depois da atualização do Windows');
    await say(service, 'confirmo');
    expect((await repository.find('INC-20311'))?.entries).toHaveLength(2);
    await say(service, 'Senha do SAP bloqueada de novo, já tentei trocar');
    await say(service, 'confirmo');
    expect((await repository.find('INC-20150'))?.status).toBe('open');
  });

  it('avisa quando o chamado mudou depois do rascunho', async () => {
    const service = desk();
    const view = await say(service, 'Senha do SAP bloqueada de novo, já tentei trocar');
    now = new Date(now.getTime() + 30 * 86_400_000);
    await expect(service.confirm(as('ana'), Object.keys(view.drafts)[0] as string)).rejects.toMatchObject({
      status: 409,
    });
  });
});

describe('sistema de chamados instável', () => {
  it('tenta de novo sozinho quando a queda é curta', async () => {
    const service = desk();
    const draft = await withDraft(service);
    down = true;
    setTimeout(() => (down = false), 6);
    expect((await service.confirm(as('ana'), draft)).drafts[draft]?.status).toBe('confirmed');
  });

  it('guarda o rascunho quando a queda é longa', async () => {
    const service = desk();
    const draft = await withDraft(service);
    down = true;
    await expect(service.confirm(as('ana'), draft)).rejects.toMatchObject({ status: 503 });
    down = false;
    expect((await service.confirm(as('ana'), draft)).drafts[draft]?.status).toBe('confirmed');
  });
});

describe('privacidade', () => {
  it('não deixa confirmar, editar nem cancelar rascunho de outra pessoa', async () => {
    const service = desk();
    const draft = await withDraft(service);
    await expect(service.confirm(as('bruno'), draft)).rejects.toMatchObject({ status: 404 });
    await expect(service.cancel(as('bruno'), draft)).rejects.toMatchObject({ status: 404 });
    await expect(service.edit(as('bruno'), draft, { title: 'Outro', description: 'Outro texto' })).rejects.toThrow();
  });

  it('mostra a cada pessoa só a própria conversa', async () => {
    const service = desk();
    await say(service, 'Qual o horário do service desk?');
    expect((await service.current(person('bruno'))).messages).toHaveLength(0);
  });
});

describe('transferência e console', () => {
  it('cala o agent enquanto espera e durante o atendimento, e volta quando devolvem', async () => {
    const service = desk();
    const waiting = await say(service, 'Quero falar com um atendente');
    expect(waiting.state).toBe('waiting_analyst');
    expect(last(await say(service, 'Oi?'))?.role).toBe('employee');

    await service.assume(as('rafael'), waiting.id);
    await service.reply(as('rafael'), waiting.id, 'Oi, Ana. Sou o Rafael.');
    expect(last(await say(service, 'Oi, Rafael'))?.role).toBe('employee');

    await service.giveBack(as('rafael'), waiting.id);
    expect(last(await say(service, 'Qual o horário do service desk?'))?.role).toBe('agent');
  });

  it('leva ao N2 o chamado vencido que estava na tela', async () => {
    const service = desk();
    await say(service, 'INC-20311');
    const { handoff } = await say(service, 'Falar com um analista');
    expect(handoff).toMatchObject({ reason: 'overdue', team: 'Suporte N2', ticketId: 'INC-20311' });
  });

  it('descarta a resposta do agent quando um analista assume no meio', async () => {
    const service = desk();
    const { id } = await store.open('ana');
    const addMessage = store.addMessage.bind(store);
    // O analista assume no último instante antes de a resposta pronta ser gravada.
    vi.spyOn(store, 'addMessage').mockImplementation(async (...args) => {
      if (args[1].role === 'agent') await service.assume(as('rafael'), id);
      return addMessage(...args);
    });
    const view = await say(service, 'Como está meu chamado?');
    expect(view.state).toBe('with_analyst');
    expect(view.messages.some(({ role }) => role === 'agent')).toBe(false);
  });

  it('impede dois analistas na mesma conversa e resposta de quem não assumiu', async () => {
    const service = desk();
    const { id } = await say(service, 'Quero falar com um atendente');
    await expect(service.reply(as('julia'), id, 'Oi')).rejects.toThrow(/Assuma/);
    await service.assume(as('rafael'), id);
    await service.assume(as('rafael'), id);
    await expect(service.assume(as('julia'), id)).rejects.toMatchObject({ status: 409 });
  });

  it('marca o chamado do atendimento como em andamento e encerra', async () => {
    const service = desk();
    const view = await say(service, 'A internet caiu e minha equipe está parada');
    expect(view.state).toBe('waiting_analyst');
    const confirmed = await service.confirm(as('ana'), Object.keys(view.drafts)[0] as string);
    const ticketId = confirmed.handoff?.ticketId as string;
    await service.assume(as('rafael'), view.id);
    expect(await repository.find(ticketId)).toMatchObject({ status: 'in_progress', assignee: 'Rafael Lima' });
    await service.close(as('rafael'), view.id);
    await expect(service.assume(as('rafael'), view.id)).rejects.toMatchObject({ status: 409 });
    expect((await service.current(person('ana'))).messages).toHaveLength(0);
  });

  it('mostra os chamados do funcionário, e abre mesmo com o legado fora do ar', async () => {
    const service = desk();
    await seedConversations(store, now);
    const [first] = (await service.list()).filter(({ state }) => state === 'waiting_analyst');
    expect(first).toMatchObject({ employee: { name: 'Carla Dias' }, unread: 1, handoff: { confidence: 41 } });
    const opened = await service.inspect(as('rafael'), first?.id as string);
    expect(opened.tickets?.map(({ id }) => id)).toEqual(['REQ-10467']);
    expect((await service.list()).find(({ id }) => id === first?.id)?.unread).toBe(0);
    down = true;
    expect((await service.inspect(as('rafael'), opened.id)).tickets).toBeNull();
    await expect(service.inspect(as('rafael'), 'nao-existe')).rejects.toMatchObject({ status: 404 });
  });
});

describe('duas instâncias com o mesmo banco', () => {
  it('cria um chamado só quando as duas recebem a mesma confirmação', async () => {
    const [first, second] = [desk(), desk()];
    const draft = await withDraft(first);
    const clicks = await Promise.allSettled([first.confirm(as('ana'), draft), second.confirm(as('ana'), draft)]);
    expect(clicks.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await repository.listByRequester('ana')).toHaveLength(6);
  });

  it('deixa um analista só assumir', async () => {
    const [first, second] = [desk(), desk()];
    const { id } = await say(first, 'Quero falar com um atendente');
    const results = await Promise.allSettled([first.assume(as('rafael'), id), second.assume(as('julia'), id)]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  });

  it('libera a conversa se uma instância cair no meio da resposta', async () => {
    const { id } = await store.open('ana');
    expect(await store.acquire(id, 90_000)).toBe(true);
    await expect(desk().send(as('ana'), 'Oi', () => undefined)).rejects.toMatchObject({ status: 409 });
    now = new Date(now.getTime() + 91_000);
    expect((await desk().send(as('ana'), 'Oi', () => undefined)).sent).toBe(1);
  });
});

describe('limites', () => {
  it('para em 30 mensagens e libera em uma conversa nova', async () => {
    const service = desk();
    const { id } = await store.open('ana');
    for (let index = 0; index < 30; index++) await store.addMessage(id, { role: 'employee', text: 'oi' });
    await expect(say(service, 'mais uma')).rejects.toMatchObject({ status: 409 });
    expect((await service.startOver(person('ana'))).sent).toBe(0);
    expect((await service.startOver(person('ana'))).sent).toBe(0);
  });

  it('segura rajada de mensagens', async () => {
    const service = desk();
    for (let index = 0; index < 10; index++) await service.send(as('ana'), 'férias', () => undefined);
    await expect(service.send(as('ana'), 'férias', () => undefined)).rejects.toMatchObject({ status: 429 });
  });

  it('não troca de conversa enquanto um analista atende', async () => {
    const service = desk();
    await say(service, 'Quero falar com um atendente');
    await expect(service.startOver(person('ana'))).rejects.toThrow(/analista/);
  });
});

describe('modelo fora do ar', () => {
  it('oferece um analista, e o pedido funciona sem o modelo', async () => {
    const service = desk({ model: 'ollama/ausente' });
    const failed = await say(service, 'Minha impressora parou');
    expect(last(failed)?.cards[0]).toMatchObject({ kind: 'options', options: ['Falar com um analista'] });
    const waiting = await say(service, 'Falar com um analista');
    expect(waiting).toMatchObject({ state: 'waiting_analyst', handoff: { summary: 'Minha impressora parou' } });
  }, 30_000);

  it('respeita o teto diário de gasto', async () => {
    const service = desk({ dailyTurns: 1 });
    await say(service, 'Quantos dias de férias eu tenho?');
    expect(last(await say(service, 'E o salário?'))?.text).toContain('Não consegui responder agora');
  });

  it('transmite passos e texto enquanto o turno acontece', async () => {
    const events: TurnEvent['type'][] = [];
    await desk().send(as('ana'), 'Qual o horário do service desk?', ({ type }) => events.push(type));
    expect(new Set(events)).toEqual(new Set(['step', 'card', 'text']));
  });
});
