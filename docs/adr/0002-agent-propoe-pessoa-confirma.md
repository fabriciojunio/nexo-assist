# 0002: O agent propõe, a pessoa confirma

**Situação:** aceita em 27/12/2026.

**Contexto.** O desafio pede confirmação antes de criar ou atualizar. Pedir isso só na instrução deixa a
garantia nas mãos do modelo.

**Decisão.** O agent não tem ferramenta de escrita. Ele cria um rascunho no banco do chat, e a gravação
acontece em `ServiceDesk.write`, chamada pelo botão ou por uma resposta que o código reconhece ("confirmo",
"pode abrir"). A chave de idempotência é conversa mais rascunho.

**Consequências.** Injeção de instrução não consegue gravar, e clique duplo ou nova tentativa não duplicam. A
pessoa dá um passo a mais em todo chamado.
