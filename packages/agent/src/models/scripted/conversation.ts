import type { MastraModelConfig } from '@mastra/core/llm';

export type ScriptedModel = Extract<MastraModelConfig, { specificationVersion: 'v2' }>;
type CallOptions = Parameters<ScriptedModel['doStream']>[0];
type Prompt = CallOptions['prompt'];

export type ToolOutput = Record<string, unknown>;

/** O que as regras precisam saber da conversa, já separado do formato do SDK. */
export type Conversation = {
  current: string;
  /** Fala anterior do agent, com os marcadores de cartão escritos por `toModelMessages`. */
  previousReply: string;
  /** Mensagens do funcionário antes da atual, da mais recente para a mais antiga. */
  earlier: string[];
  /** Resultado de cada ferramenta já chamada neste turno. */
  results: Map<string, ToolOutput>;
};

const isRecord = (value: unknown): value is ToolOutput => typeof value === 'object' && value !== null;

function textOf(message: Prompt[number]): string {
  if (typeof message.content === 'string') return message.content;
  return message.content.map((part) => (part.type === 'text' ? part.text : '')).join('');
}

export function readConversation(prompt: Prompt): Conversation {
  const last = prompt.findLastIndex(({ role }) => role === 'user');
  const before = prompt.slice(0, Math.max(last, 0));
  const results = new Map<string, ToolOutput>();
  for (const message of prompt.slice(last + 1)) {
    if (message.role !== 'tool') continue;
    for (const part of message.content) {
      const value: unknown = part.output.type === 'json' ? part.output.value : part.output;
      if (isRecord(value)) results.set(part.toolName, value);
    }
  }
  const current = prompt[last];
  const reply = before.findLast(({ role }) => role === 'assistant');
  return {
    current: current ? textOf(current) : '',
    previousReply: reply ? textOf(reply) : '',
    earlier: before
      .filter(({ role }) => role === 'user')
      .map(textOf)
      .reverse(),
    results,
  };
}
