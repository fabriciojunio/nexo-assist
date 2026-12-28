import { Agent } from '@mastra/core/agent';
import type { MastraModelConfig } from '@mastra/core/llm';
import { employeeContext, instructionsFor, toModelMessages } from './instructions.ts';
import { createServiceDeskTools } from './tools.ts';
import { TurnContext, type TurnDependencies } from './turn-context.ts';
import type { Card, Handoff, HistoryMessage, Step } from './types.ts';

const MAX_MODEL_CALLS = 6;
const MAX_OUTPUT_TOKENS = 700;

export type Usage = { inputTokens: number; outputTokens: number };
export type TurnResult = {
  text: string;
  cards: Card[];
  steps: Step[];
  handoff: Handoff | null;
  usage: Usage;
};

export class ModelUnavailableError extends Error {
  override name = 'ModelUnavailableError';
}

export type TurnInput = TurnDependencies & {
  /** Nome da empresa atendida, como aparece para o funcionário. */
  company: string;
  model: MastraModelConfig;
  history: HistoryMessage[];
  signal?: AbortSignal | undefined;
};

/** Um turno: o modelo escolhe as ferramentas, as regras rodam no código e os eventos saem na hora. */
export async function runTurn({ company, model, history, signal, ...dependencies }: TurnInput): Promise<TurnResult> {
  const turn = new TurnContext(dependencies);
  const agent = new Agent({
    id: 'nexo-assist',
    name: 'Nexo Assist',
    instructions: instructionsFor(company),
    model,
    tools: createServiceDeskTools(turn),
  });

  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  try {
    const stream = await agent.stream(toModelMessages(history), {
      system: employeeContext(dependencies.employee, dependencies.now()),
      maxSteps: MAX_MODEL_CALLS,
      stopWhen: () => turn.finished,
      modelSettings: { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 0.2 },
      ...(signal ? { abortSignal: signal } : {}),
    });
    for await (const chunk of stream.fullStream) {
      if (chunk.type === 'text-delta' && !turn.finished) turn.say(chunk.payload.text);
      if (chunk.type === 'error') throw chunk.payload.error;
    }
    const total = await stream.totalUsage;
    usage.inputTokens = total.inputTokens ?? 0;
    usage.outputTokens = total.outputTokens ?? 0;
  } catch (error) {
    // Com rascunho ou pergunta já na tela, o turno está completo: a falha veio depois.
    if (!turn.finished) throw new ModelUnavailableError('O modelo não respondeu', { cause: error });
  }

  if (turn.text.trim() === '') throw new ModelUnavailableError('O modelo terminou sem resposta');
  return { text: turn.text.trim(), cards: turn.cards, steps: turn.steps, handoff: turn.handoff, usage };
}
