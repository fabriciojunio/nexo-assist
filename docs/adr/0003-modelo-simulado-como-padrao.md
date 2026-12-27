# 0003: Modelo simulado como padrão

**Situação:** aceita em 27/12/2026.

**Contexto.** Quem avalia precisa rodar o projeto em minutos, sem criar conta em provedor, e a esteira precisa
de um resultado que não mude sozinho.

**Decisão.** Um modelo por regras implementa a mesma interface de um provedor real e passa pelo Mastra e pelas
ferramentas de verdade. Trocar para um LLM é só configuração.

**Consequências.** Testes rápidos e determinísticos. O risco é confundir "passa no simulado" com "decide bem":
por isso a avaliação com modelo real é um fluxo separado, e o README diz o que cada uma prova.
