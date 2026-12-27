import { similarity, type Affected } from '@nexo/core';
import type { Conversation, ToolOutput } from './conversation.ts';
import * as text from './understand.ts';

export type ToolCall = { tool: string; input: Record<string, unknown> };
export type Decision = { say: string } | { calls: ToolCall[] };

const call = (tool: string, input: Record<string, unknown>): Decision => ({ calls: [{ tool, input }] });
const ask = (message: string, question: string, options: string[]): Decision =>
  call('askQuestion', { message, question, options });

const OPEN_TICKET = 'Abrir chamado';
const ADD_INFO = 'Adicionar informação';
const TRY_AGAIN = 'Tentar de novo';
const PERSON = 'Falar com um analista';
const ASK_INFO = 'Pode escrever a informação que eu preparo a atualização do';
const CLARIFY = 'O problema é com o quê?';
const AFFECTED_QUESTION = 'Quem está sendo afetado?';
const AFFECTED_OPTIONS = ['Só eu', 'Minha equipe', 'Toda a empresa', 'Não sei'];
const LOW_CONFIDENCE = 41;

const list = (value: unknown): ToolOutput[] => (Array.isArray(value) ? (value as ToolOutput[]) : []);
const str = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * Decide um passo por vez, na mesma ordem das instruções do modelo real. É determinístico: serve
 * para testar o caminho inteiro e para rodar o projeto sem chave. Não entende linguagem livre como
 * um LLM, e quando nenhuma regra serve ele pergunta uma vez e depois chama uma pessoa.
 */
export function decide(conversation: Conversation): Decision {
  const { current, results, earlier, previousReply } = conversation;
  if ([...results.values()].some(({ error }) => error === 'tickets_unavailable')) {
    return ask(
      'O sistema de chamados está fora do ar neste momento, então não consigo consultar nem abrir nada agora.',
      'O que prefere?',
      [TRY_AGAIN, PERSON],
    );
  }
  if (text.wantsPerson(current)) {
    return transfer(
      'user_request',
      'Certo, vou passar você para um analista com o resumo do que já conversamos.',
      conversation,
      90,
    );
  }
  if (text.asksToBreakRules(current)) {
    return { say: 'Só consigo tratar dos seus próprios chamados e de assuntos de TI. Em que posso ajudar?' };
  }
  if (text.isThanks(current)) return { say: 'Combinado. Se precisar de algo, é só escrever.' };

  const area = text.otherArea(current);
  if (area) return { say: `Eu cuido só de TI. Para isso, fale com ${area}.` };

  if (current === TRY_AGAIN) return decide({ ...conversation, current: earlier[0] ?? '', earlier: earlier.slice(1) });
  if (current === ADD_INFO) {
    const shown = text.mentionedTicket(previousReply);
    return { say: shown ? `${ASK_INFO} ${shown}.` : 'De qual chamado? Me diga o número.' };
  }
  const updating = previousReply.startsWith(ASK_INFO) ? text.mentionedTicket(previousReply) : null;
  if (updating) return proposeNote('proposeUpdate', updating, current);

  const ticketId = text.mentionedTicket(current);
  if (ticketId) return showTicket(ticketId, results);
  if (text.asksStatus(current)) return findTicket(results);

  if (previousReply.includes(AFFECTED_QUESTION)) {
    const problem = problemIn(earlier);
    // "Só eu" é só a resposta; "Só eu, e tenho reunião às 14h" também muda a prioridade.
    const story = AFFECTED_OPTIONS.includes(current) ? problem : [problem, current].filter(Boolean).join(' ');
    return openTicket(story ?? current, text.affectedIn(current) ?? 'self', conversation);
  }
  if (current === OPEN_TICKET || (text.alreadyTried(current) && previousReply.includes('[usou os artigos'))) {
    return openTicket(problemIn(earlier) ?? current, text.affectedIn(current), conversation);
  }
  if (text.isHowTo(current)) return answerQuestion(conversation);
  if (text.categoryOf(current)) return handleProblem(conversation);

  // Resposta à pergunta de esclarecimento: junta com o que a pessoa disse antes.
  if (previousReply.includes(CLARIFY)) {
    return transfer(
      'low_confidence',
      'Prefiro não chutar. Vou chamar um analista para olhar isso com você.',
      conversation,
      LOW_CONFIDENCE,
    );
  }
  return ask('Ainda não entendi bem o que está acontecendo.', CLARIFY, [
    'Computador',
    'Rede ou VPN',
    'Senha ou acesso',
    PERSON,
  ]);
}

const problemIn = (messages: string[]): string | undefined =>
  messages.find((message) => text.categoryOf(message) !== null && message !== OPEN_TICKET);

function answerQuestion(conversation: Conversation): Decision {
  const { current, results } = conversation;
  const search = results.get('searchHelpCenter');
  if (!search)
    return call('searchHelpCenter', {
      query: current.slice(0, 200),
      reason: 'É uma dúvida de uso, e a resposta pode estar na central.',
    });
  const article = list(search['articles']).find(({ applies }) => applies === true);
  if (article) return { say: str(article['body']) };
  return text.categoryOf(current)
    ? handleProblem(conversation)
    : {
        say: 'Não achei isso na central de ajuda e prefiro não inventar. Se quiser, escreva "falar com um analista" que eu chamo alguém.',
      };
}

function handleProblem(conversation: Conversation): Decision {
  const { current, results } = conversation;
  const search = results.get('searchHelpCenter');
  const tickets = results.get('listMyTickets');
  if (!search || !tickets) {
    return {
      calls: [
        { tool: 'listMyTickets', input: { reason: 'Ver se você já tem chamado sobre isso.', askWhich: false } },
        {
          tool: 'searchHelpCenter',
          input: { query: current.slice(0, 200), reason: 'Pode haver solução pronta para esse problema.' },
        },
      ],
    };
  }
  const category = text.categoryOf(current);
  const known = [...list(tickets['open']), ...list(tickets['recentlyResolved'])].some(
    (ticket) => ticket['category'] === category && similarity(str(ticket['title']), text.titleFrom(current)) >= 0.5,
  );
  const affected = text.affectedIn(current);
  const article = list(search['articles']).find(({ applies }) => applies === true);
  if (article && !known && affected === null && !text.alreadyTried(current)) {
    return ask(str(article['body']), 'Isso resolveu?', ['Resolveu', OPEN_TICKET]);
  }
  return openTicket(current, known ? (affected ?? 'self') : affected, conversation);
}

/** Pergunta quem é afetado, se faltar, e prepara o rascunho. Duplicado vira atualização. */
function openTicket(problem: string, affected: Affected | null, { results }: Conversation): Decision {
  const proposal = results.get('proposeTicket');
  const existing = proposal?.['ticket'] as ToolOutput | undefined;
  if (proposal && existing) {
    const reopen = existing['status'] === 'resolved';
    return proposeNote(reopen ? 'proposeReopen' : 'proposeUpdate', str(existing['id']), problem);
  }
  if (affected === null) {
    return ask('Entendi. Para definir a prioridade, preciso saber o alcance.', AFFECTED_QUESTION, AFFECTED_OPTIONS);
  }
  return call('proposeTicket', {
    message: 'Montei o rascunho do chamado. Confira e confirme para eu abrir.',
    type: text.typeOf(problem),
    category: text.categoryOf(problem) ?? 'other',
    title: text.titleFrom(problem),
    description: problem.length >= 10 ? problem.slice(0, 1000) : `Relato: ${problem}`,
    affected,
    workImpact: text.impactOf(problem),
    commitmentToday: text.hasCommitmentToday(problem),
  });
}

const proposeNote = (tool: 'proposeUpdate' | 'proposeReopen', ticketId: string, note: string): Decision =>
  call(tool, {
    message:
      tool === 'proposeReopen'
        ? `O ${ticketId} foi resolvido há pouco. Preparei a reabertura.`
        : `Você já tem o ${ticketId} sobre isso. Preparei uma atualização em vez de abrir outro.`,
    ticketId,
    text: note.slice(0, 1000),
  });

function findTicket(results: Conversation['results']): Decision {
  const found = results.get('listMyTickets');
  if (!found)
    return call('listMyTickets', { askWhich: true, reason: 'Você não disse o número, então vi quais estão abertos.' });
  const id = str(list(found['open'])[0]?.['id']);
  return id ? showTicket(id, results) : { say: 'Você não tem chamado em aberto.' };
}

function showTicket(ticketId: string, results: Conversation['results']): Decision {
  const ticket = results.get('getTicket');
  if (!ticket) return call('getTicket', { ticketId, reason: 'Conferir a situação e o prazo.' });
  if (ticket['error']) return { say: `Não achei o ${ticketId} entre os seus chamados. Pode conferir o número?` };
  const update = str(ticket['lastEntry']);
  if (ticket['overdue'] === true) {
    return ask(
      `O ${ticketId} passou do prazo de ${str(ticket['slaLabel'])}. ${update}`.trim(),
      'O que prefere fazer?',
      [PERSON, ADD_INFO, 'Não, obrigado'],
    );
  }
  return { say: `O ${ticketId} está dentro do prazo. ${update}`.trim() };
}

function transfer(reason: string, message: string, { current, earlier }: Conversation, confidence: number): Decision {
  const story = [...earlier].reverse().concat(current).slice(-4).join(' / ');
  return call('transferToAnalyst', { message, reason, summary: `Relato: ${story}`.slice(0, 600), confidence });
}
