import type { HelpCenter } from './knowledge/search.ts';
import type { Card, DraftStore, Employee, Handoff, Step, TicketGateway } from './types.ts';

export type TurnEvent = { type: 'step'; step: Step } | { type: 'text'; delta: string } | { type: 'card'; card: Card };

export type TurnDependencies = {
  employee: Employee;
  tickets: TicketGateway;
  helpCenter: HelpCenter;
  drafts: DraftStore;
  now: () => Date;
  emit: (event: TurnEvent) => void;
};

/** O que aconteceu num turno. As ferramentas escrevem aqui; o chamador lê no final. */
export class TurnContext {
  readonly steps: Step[] = [];
  readonly cards: Card[] = [];
  text = '';
  handoff: Handoff | null = null;
  /** Ligado por ferramenta que encerra o turno (pergunta, rascunho, transferência). */
  finished = false;
  readonly dependencies: TurnDependencies;

  constructor(dependencies: TurnDependencies) {
    this.dependencies = dependencies;
  }

  addStep(step: Step): void {
    this.steps.push(step);
    this.dependencies.emit({ type: 'step', step });
  }

  addCard(card: Card): void {
    this.cards.push(card);
    this.dependencies.emit({ type: 'card', card });
  }

  say(delta: string): void {
    this.text += delta;
    this.dependencies.emit({ type: 'text', delta });
  }

  /** Encerra o turno com a fala da ferramenta, a menos que o modelo já tenha falado. */
  finish(message: string, card?: Card): void {
    if (this.text.trim() === '') this.say(message);
    if (card) this.addCard(card);
    this.finished = true;
  }
}
