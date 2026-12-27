# Design

As telas seguem o protótipo entregue com o desafio. Os valores ficam só em
[`tokens.css`](apps/web/src/styles/tokens.css), e `npm run contrast` confere o contraste (WCAG AA).

- **Tipografia:** Newsreader nos títulos de abertura e Schibsted Grotesk no resto, servidas pela própria
  aplicação. Ícones Lucide.
- **Cor:** tinta escura para quem escreve, branco para o agent, verde para o analista. Azul só em ação e
  seleção. Âmbar é espera, vermelho é transferência ou erro. Cor nunca é o único sinal: há sempre um texto.
- **O que chama atenção:** a linha de ações acima da resposta, porque a decisão visível é o centro do produto.

## O que mudei em relação ao protótipo

| Mudança                                          | Motivo                                                 |
| ------------------------------------------------ | ------------------------------------------------------ |
| "por quê" ao lado das ações                      | O protótipo mostra o que foi feito, mas não o motivo   |
| Números da entrada trocados por fatos das regras | "72% resolvidos" não seria verdade com dados simulados |
| Atalho `Ctrl ↵` em vez de `⌘ ↵`                  | Os computadores da Nexo usam Windows                   |
| Resumo do agent no topo da conversa do console   | O analista entende o caso sem ler tudo                 |
| Bordas de campo mais escuras                     | Contraste mínimo de 3:1                                |
| Versão para celular                              | O protótipo só tem telas grandes                       |
