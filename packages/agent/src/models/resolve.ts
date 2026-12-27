import type { MastraModelConfig } from '@mastra/core/llm';
import { createScriptedModel } from './scripted/model.ts';

export type ModelSettings = {
  /** "simulado" ou "provedor/modelo", como "openai/gpt-5-mini" ou "ollama/qwen3:4b". */
  name: string;
  /** Endereço compatível com a API da OpenAI, para modelo próprio como o Ollama. */
  url?: string | undefined;
  apiKey?: string | undefined;
};

export const SIMULATED = 'simulado';

export function resolveModel({ name, url, apiKey }: ModelSettings): MastraModelConfig {
  if (name === SIMULATED) return createScriptedModel();
  const slash = name.indexOf('/');
  if (slash < 1 || slash === name.length - 1) {
    throw new Error(`AGENT_MODEL inválido: "${name}". Use "simulado" ou "provedor/modelo".`);
  }
  const id = name as `${string}/${string}`;
  return { id, ...(url ? { url } : {}), ...(apiKey ? { apiKey } : {}) };
}
