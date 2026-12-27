import { buildHandoff } from '@nexo/agent';
import type { SessionUser } from '../shared/types.ts';
import type { Accounts } from './accounts.ts';
import type { ConversationStore } from './conversations.ts';

/** Dados simulados: pessoas, áreas e conversas inventadas para demonstração. */
export const PEOPLE: SessionUser[] = [
  { id: 'ana', name: 'Ana Souza', department: 'Financeiro', operatingSystem: 'Windows 11', role: 'employee' },
  { id: 'bruno', name: 'Bruno Costa', department: 'Comercial', operatingSystem: 'Windows 10', role: 'employee' },
  { id: 'carla', name: 'Carla Dias', department: 'Contabilidade', operatingSystem: 'Windows 11', role: 'employee' },
  { id: 'rafael', name: 'Rafael Lima', department: 'Suporte N2', operatingSystem: 'Windows 11', role: 'analyst' },
  { id: 'julia', name: 'Júlia Prado', department: 'Suporte N1', operatingSystem: 'Windows 11', role: 'analyst' },
].map((person) => ({
  ...person,
  role: person.role as SessionUser['role'],
  email: `${person.name
    .normalize('NFD')
    .replace(/[^\w ]/g, '')
    .toLowerCase()
    .replace(' ', '.')}@nexo.com.br`,
}));

export async function seedPeople(accounts: Accounts, password: string): Promise<void> {
  for (const person of PEOPLE) await accounts.add(person, password);
}

/** Duas conversas prontas, para o console não abrir vazio na primeira execução. */
export function seedConversations(store: ConversationStore, now: Date): void {
  if (store.summaries(1).length > 0) return;

  const resolved = store.open('bruno');
  store.addMessage(resolved.id, { role: 'employee', author: 'Bruno Costa', text: 'Qual o horário do service desk?' });
  store.addMessage(resolved.id, {
    role: 'agent',
    text: 'O service desk atende de segunda a sexta, das 8h às 18h. Fora desse horário há plantão só para casos críticos.',
    steps: [
      {
        label: 'buscou na central de ajuda',
        reason: 'É uma dúvida de uso.',
        result: 'Achou "Horário de atendimento do service desk".',
        status: 'ok',
        ms: 12,
      },
    ],
  });
  store.change(resolved.id, { state: 'resolved', analystId: null, handoff: null });

  const waiting = store.open('carla');
  const text = 'O sistema fica estranho quando vou fechar o mês, mas não aparece erro.';
  store.addMessage(waiting.id, { role: 'employee', author: 'Carla Dias', text });
  const handoff = buildHandoff({ reason: 'low_confidence', summary: text, confidence: 41 }, now);
  store.addMessage(waiting.id, {
    role: 'agent',
    text: 'Não tenho segurança para resolver isso sozinho, então chamei um analista com o resumo da conversa.',
    cards: [{ kind: 'handoff', handoff }],
    steps: [
      {
        label: 'chamou um analista',
        reason: 'A descrição não bate com nenhum artigo nem chamado, e perguntar de novo não ajudaria.',
        result: 'Encaminhado para Suporte N1, com confiança de 41%.',
        status: 'ok',
        ms: 3,
      },
    ],
  });
  store.change(waiting.id, { state: 'waiting_analyst', analystId: null, handoff });
  store.addMessage(waiting.id, { role: 'system', text: `Transferida para ${handoff.team}` });
}
