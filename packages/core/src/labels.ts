import type { Affected, Category, Priority, TicketStatus, TicketType } from './ticket.ts';

/** Textos em português mostrados na tela e nas respostas. O código usa só os valores em inglês. */
export const TYPE_LABEL: Record<TicketType, string> = {
  incident: 'Incidente',
  request: 'Requisição',
};
export const CATEGORY_LABEL: Record<Category, string> = {
  access: 'Acesso',
  network: 'Rede e VPN',
  hardware: 'Hardware',
  software: 'Software',
  email: 'E-mail',
  other: 'Outros',
};
export const PRIORITY_LABEL: Record<Priority, string> = {
  critical: 'Crítica',
  high: 'Alta',
  medium: 'Média',
  low: 'Baixa',
};
export const AFFECTED_LABEL: Record<Affected, string> = {
  self: 'Somente você',
  team: 'Sua equipe',
  company: 'Toda a empresa',
};
export const STATUS_LABEL: Record<TicketStatus, string> = {
  open: 'Aberto',
  waiting_analyst: 'Aguardando analista',
  in_progress: 'Em andamento',
  approved: 'Aprovado',
  resolved: 'Resolvido',
};
