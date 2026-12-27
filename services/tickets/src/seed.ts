import type { Ticket } from '@nexo/core';

/**
 * Dados simulados. As datas são relativas ao momento da carga para que os casos do Anexo B
 * (aberto, vencido, resolvido há pouco, de outra pessoa) valham em qualquer dia.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

type SeedTicket = Omit<Ticket, 'createdAt' | 'updatedAt' | 'resolvedAt' | 'entries' | 'assignee'> & {
  createdDaysAgo: number;
  updatedDaysAgo: number;
  assignee?: string;
  lastEntry?: string;
};

const SEED: SeedTicket[] = [
  {
    id: 'INC-20311',
    requesterId: 'ana',
    type: 'incident',
    category: 'hardware',
    priority: 'medium',
    title: 'Notebook lento após atualização do Windows',
    affected: 'self',
    status: 'waiting_analyst',
    description: 'Lentidão geral desde a última atualização. Reiniciar e rodar o diagnóstico da central não resolveu.',
    createdDaysAgo: 7,
    updatedDaysAgo: 6,
    lastEntry: 'Diagnóstico recebido. Encaminhado para um analista.',
  },
  {
    id: 'INC-20298',
    requesterId: 'ana',
    type: 'incident',
    category: 'access',
    priority: 'medium',
    title: 'Acesso à pasta Financeiro no SharePoint',
    affected: 'self',
    status: 'in_progress',
    assignee: 'Rafael Lima',
    description: 'A pasta Financeiro aparece, mas pede permissão ao abrir.',
    createdDaysAgo: 2,
    updatedDaysAgo: 0.02,
    lastEntry: 'Permissão solicitada ao dono da pasta.',
  },
  {
    id: 'REQ-10442',
    requesterId: 'ana',
    type: 'request',
    category: 'hardware',
    priority: 'low',
    title: 'Segundo monitor para home office',
    affected: 'self',
    status: 'approved',
    description: 'Pedido de um segundo monitor para trabalhar de casa.',
    createdDaysAgo: 9,
    updatedDaysAgo: 2,
    lastEntry: 'Aprovado pela gestão. Entrega em separação.',
  },
  {
    id: 'INC-20150',
    requesterId: 'ana',
    type: 'incident',
    category: 'access',
    priority: 'medium',
    title: 'Senha do SAP bloqueada',
    affected: 'self',
    status: 'resolved',
    assignee: 'Rafael Lima',
    description: 'Conta do SAP bloqueada depois de três tentativas.',
    createdDaysAgo: 5,
    updatedDaysAgo: 4,
    lastEntry: 'Conta desbloqueada e senha provisória enviada.',
  },
  {
    id: 'INC-19877',
    requesterId: 'ana',
    type: 'incident',
    category: 'email',
    priority: 'medium',
    title: 'Outlook não sincroniza no celular',
    affected: 'self',
    status: 'resolved',
    assignee: 'Rafael Lima',
    description: 'E-mails novos não chegam no aplicativo do celular.',
    createdDaysAgo: 45,
    updatedDaysAgo: 40,
    lastEntry: 'Conta removida e adicionada de novo no aparelho.',
  },
  {
    id: 'INC-20402',
    requesterId: 'bruno',
    type: 'incident',
    category: 'network',
    priority: 'high',
    title: 'VPN desconecta a cada dez minutos',
    affected: 'self',
    status: 'open',
    description: 'A VPN cai durante chamadas com clientes. Windows 10.',
    createdDaysAgo: 0.05,
    updatedDaysAgo: 0.05,
  },
  {
    id: 'REQ-10467',
    requesterId: 'carla',
    type: 'request',
    category: 'access',
    priority: 'high',
    title: 'Acesso ao SAP para fechamento do mês',
    affected: 'self',
    status: 'waiting_analyst',
    description: 'Novo perfil no SAP, necessário para o fechamento.',
    createdDaysAgo: 3,
    updatedDaysAgo: 3,
  },
];

export function seedTickets(now: Date): Ticket[] {
  const daysAgo = (days: number): string => new Date(now.getTime() - days * DAY_MS).toISOString();
  return SEED.map(({ createdDaysAgo, updatedDaysAgo, lastEntry, assignee = null, ...ticket }) => {
    const updatedAt = daysAgo(updatedDaysAgo);
    return {
      ...ticket,
      assignee,
      createdAt: daysAgo(createdDaysAgo),
      updatedAt,
      resolvedAt: ticket.status === 'resolved' ? updatedAt : null,
      entries: lastEntry ? [{ at: updatedAt, author: 'service-desk', text: lastEntry }] : [],
    };
  });
}
