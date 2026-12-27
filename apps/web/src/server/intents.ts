import { normalize } from '@nexo/core';

export const TALK_TO_ANALYST = 'Falar com um analista';

const CONFIRM =
  /^(sim[, ]*)?(eu )?(confirmo|confirmar|confirma|pode (abrir|enviar|confirmar|criar|atualizar|reabrir))[.! ]*$/;
const CANCEL = /^(nao[, ]*)?(cancela|cancelar|cancele|descarta|descartar)[.! ]*$/;

/**
 * Três respostas que o código entende sem o modelo: gravar chamado não pode depender de
 * interpretação, e chegar a uma pessoa precisa funcionar mesmo com o modelo fora do ar.
 */
export function readCommand(text: string): 'confirm' | 'cancel' | 'analyst' | null {
  const said = normalize(text);
  if (CONFIRM.test(said)) return 'confirm';
  if (CANCEL.test(said)) return 'cancel';
  return said === normalize(TALK_TO_ANALYST) ? 'analyst' : null;
}
