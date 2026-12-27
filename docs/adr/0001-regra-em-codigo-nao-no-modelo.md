# 0001: Regra em código, interpretação no modelo

**Situação:** aceita em 27/12/2026.

**Contexto.** O Anexo A tem regras exatas (prazos em horas úteis, reabertura em até 7 dias, não duplicar) e
partes que dependem de entender a conversa. Colocar tudo na instrução do modelo é o caminho mais curto, mas
o resultado muda entre execuções e não dá para testar.

**Decisão.** O modelo escolhe a ferramenta e extrai fatos (alcance, impacto, compromisso no dia). A ferramenta
aplica a regra e pode recusar: `proposeTicket` devolve `possible_duplicate` ou `missing_affected` com a
orientação do que fazer. O modelo não informa prioridade nem prazo, só recebe.

**Consequências.** As regras têm teste unitário e valem com qualquer modelo. Em troca, regra nova exige código
e publicação, não basta mudar um texto.
