import { readConversation, type ScriptedModel } from './conversation.ts';
import { decide, type Decision } from './decide.ts';

const NO_USAGE = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
type Part = Awaited<ReturnType<ScriptedModel['doStream']>>['stream'] extends ReadableStream<infer T> ? T : never;

function* toParts(decision: Decision): Generator<Part> {
  yield { type: 'stream-start', warnings: [] };
  if ('say' in decision) {
    yield { type: 'text-start', id: 'reply' };
    // Em pedaços, para a tela receber o texto aos poucos como receberia de um LLM.
    for (const delta of decision.say.match(/\S+\s*/g) ?? []) yield { type: 'text-delta', id: 'reply', delta };
    yield { type: 'text-end', id: 'reply' };
  } else {
    for (const { tool, input } of decision.calls) {
      yield { type: 'tool-call', toolCallId: crypto.randomUUID(), toolName: tool, input: JSON.stringify(input) };
    }
  }
  yield { type: 'finish', finishReason: 'say' in decision ? 'stop' : 'tool-calls', usage: NO_USAGE };
}

/** Modelo por regras, sem rede e sem custo, com a mesma interface de um provedor real. */
export function createScriptedModel(): ScriptedModel {
  const respond: ScriptedModel['doStream'] = ({ prompt }) =>
    Promise.resolve({ stream: streamOf([...toParts(decide(readConversation(prompt)))]) });
  return {
    specificationVersion: 'v2',
    provider: 'nexo',
    modelId: 'simulado',
    supportedUrls: {},
    doGenerate: respond,
    doStream: respond,
  };
}

const streamOf = <T>(parts: T[]): ReadableStream<T> =>
  new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    },
  });
