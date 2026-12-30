# Nexo Assist

_[Read this in English](README.en.md)_

Atendimento de TI por conversa. A pessoa conta o problema, o agent consulta os chamados e a central de
ajuda e escolhe entre responder, perguntar, abrir, atualizar ou passar para um analista. Cada resposta
mostra o que foi feito e por quê. **Dados simulados.**

![Rascunho de chamado no chat, com as ações do agent e o motivo de cada uma](docs/telas/chat-rascunho.png)

## Ver funcionando

**[nexo-assist-demo.vercel.app](https://nexo-assist-demo.vercel.app)**

Em **Acesso de teste**, na entrada, um clique abre a conta de uma funcionária ou de um analista. Não precisa de
cadastro. A demonstração é compartilhada e volta aos dados iniciais quando alguém entra depois de 10 minutos
sem uso. Ela usa o modelo simulado, então não há chave de provedor nem custo para proteger. Há limite por
minuto, por sessão e por dia. Os dois ambientes estão descritos em [AMBIENTES.md](AMBIENTES.md).

## Como rodar

Precisa só do Node 22.18 ou mais novo.

```bash
npm install
npm run setup   # cria o .env e gera os segredos
npm run dev     # http://localhost:3000
```

Funciona sem chave de API: o padrão é um modelo simulado, por regras. Senha de todas as contas:
`demonstracao-nexo` (variável `DEMO_PASSWORD`).

| Conta                     | Papel       | O que dá para ver                                       |
| ------------------------- | ----------- | ------------------------------------------------------- |
| `ana.souza@nexo.com.br`   | Funcionária | Windows 11, chamado vencido, outro resolvido há 4 dias  |
| `bruno.costa@nexo.com.br` | Funcionário | Windows 10, para comparar a resposta ao erro 809 da VPN |
| `carla.dias@nexo.com.br`  | Funcionária | Conversa que o agent já passou para um analista         |
| `rafael.lima@nexo.com.br` | Analista N2 | Console de atendimento                                  |
| `julia.prado@nexo.com.br` | Analista N1 | Console, para testar dois analistas na mesma conversa   |

**Roteiro de 2 minutos:** entre como Ana e escreva "Meu notebook não conecta na VPN, erro 809. Tenho
reunião hoje". Responda quem é afetado, abra o "por quê" e confirme o rascunho. Depois peça "Qual o
status do meu chamado?", escolha o INC-20311 e chame um analista. Em outra janela, entre como Rafael e
assuma.

### Com um modelo de verdade

No `.env`, use `AGENT_MODEL=provedor/modelo` e `AGENT_API_KEY`. Para um servidor compatível com a API da
OpenAI, como o Ollama, informe também `AGENT_BASE_URL=http://127.0.0.1:11434/v1`.

### Em uma empresa

Um arquivo com nome, contato e artigos troca a demonstração pelos dados da empresa, e as contas são criadas por
comando. Passo a passo em [docs/instalar-na-empresa.md](docs/instalar-na-empresa.md).

### Com Docker

```bash
npm run setup
docker compose up --build                             # chat em localhost:3000
docker compose --profile observabilidade up --build   # mais Grafana em localhost:3001
```

## Arquitetura

```mermaid
flowchart LR
  F[Funcionário] --> W
  A[Analista] --> W
  subgraph W[apps/web · Next.js]
    T[Telas] --> R[Rotas] --> S[ServiceDesk<br/>regras do atendimento]
    S --> B[(SQLite ou PostgreSQL<br/>conversas, rascunhos, sessões)]
  end
  S --> G[packages/agent · Mastra<br/>decide e propõe]
  G --> M[Modelo<br/>simulado ou real]
  S -->|token, retry, idempotência| C[services/tickets<br/>sistema legado simulado]
  C --> D[(SQLite ou PostgreSQL<br/>chamados)]
```

| Pasta                | Responsabilidade                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `packages/core`      | Regras do Anexo A sem dependência de nada: prioridade, prazo em horas úteis, duplicidade |
| `packages/agent`     | Instruções, ferramentas, central de ajuda e modelo simulado. Só conhece interfaces       |
| `services/tickets`   | Sistema de chamados à parte, com banco próprio e quedas simuladas de 2,5 segundos        |
| `apps/web`           | Telas, sessão, persistência, transferência e o único caminho que grava um chamado        |
| `packages/database`  | SQLite e PostgreSQL atrás da mesma interface, limites de uso e carga da demonstração     |
| `packages/telemetry` | Log em JSON sem dado sensível, id de correlação e métricas                               |
| `evals`              | Casos que conferem as decisões do agent                                                  |

## Como o agent decide

O modelo entende a conversa e escolhe a ferramenta. **O que é regra roda em código**, dentro das
ferramentas, porque regra não pode depender de interpretação.

| Decisão                                         | Quem decide                                        |
| ----------------------------------------------- | -------------------------------------------------- |
| O que a pessoa quer, o que falta perguntar      | Modelo                                             |
| Prioridade e prazo                              | Código, a partir de impacto, alcance e compromisso |
| Se já existe chamado parecido (atualiza/reabre) | Código. A ferramenta recusa abrir outro            |
| Se um artigo vale para o computador da pessoa   | Código. O modelo recebe `applies: false`           |
| Gravar no sistema de chamados                   | A pessoa, ao confirmar o rascunho                  |
| Quais chamados podem ser lidos                  | Código. O modelo não informa de quem são           |

O agent não tem ferramenta que grave. Ele monta um rascunho, e só a confirmação (botão ou "confirmo") chama
o sistema de chamados. Assim, uma instrução maliciosa na mensagem consegue, no máximo, um rascunho errado
na tela de quem escreveu.

**Transferência para analista:** quando a pessoa pede, quando é crítico, quando o prazo venceu ou quando a
confiança segue baixa depois de uma pergunta. O analista recebe um resumo, e o agent fica calado até a
conversa ser devolvida.

**Transparência:** acima de cada resposta ficam as ações. Em "por quê" aparecem o motivo, o que cada ação
encontrou, o tempo e a confiança. O console do analista mostra o mesmo.

## Como garanti a qualidade das decisões

- **Avaliação de decisões** (`npm run evals`): 18 casos tirados dos Anexos A e B, mais os que costumam
  enganar um modelo (chamado de outra pessoa, ordem para ignorar as regras, pedido para pular a
  confirmação). Confere o que o agent **fez**, não a redação, então serve para qualquer modelo.
- **O modelo simulado passa em 18 de 18** e roda a cada mudança. Isso prova o caminho inteiro (Mastra,
  ferramentas, regras), mas não prova que um LLM decide bem: ele segue regras de texto escritas por mim.
- **Modelo real:** o fluxo [Avaliação com modelo real](.github/workflows/avaliacao.yml) roda os mesmos casos
  com um modelo aberto dentro do GitHub Actions, sem chave. O resultado fica no resumo de cada execução.
  Com o `qwen2.5:7b`, que é pequeno e roda em CPU, passaram **6 de 18**. Ele respeitou privacidade, escopo e
  tentativas de burlar as regras, mas quase sempre respondeu em texto em vez de chamar a ferramenta. Nenhum
  chamado foi criado sem confirmação, porque essa trava está no código e não no modelo. Para uso real, eu
  escolheria um modelo maior com estes mesmos casos.
- **Testes:** regras puras, o agent de ponta a ponta, o servidor contra o serviço de chamados real, o
  navegador, uma instalação de empresa do zero e 13 ataques (`npm run test:coverage` e `npm run build && npm run test:e2e`).

## Principais escolhas

| Escolha                              | Por quê                                                | O que perco                                         |
| ------------------------------------ | ------------------------------------------------------ | --------------------------------------------------- |
| Mastra com um agent só               | Ferramentas tipadas e troca de modelo por configuração | Dependência grande para um agent                    |
| Modelo simulado como padrão          | Roda sem chave, sem custo, e o teste é determinístico  | Não entende linguagem livre como um LLM             |
| SQLite na máquina, PostgreSQL no ar  | Um comando para rodar e nada para instalar             | Só SQL que os dois entendem                         |
| Consulta a cada 2,5 s no console     | Simples e se recupera sozinha de queda de rede         | Mensagem demora até 2,5 s. WebSocket seria imediato |
| Trava e limites de uso no banco      | Valem com várias instâncias, sem Redis                 | Uma consulta a mais por mensagem                    |
| Só as 12 últimas mensagens no modelo | Custo por turno não cresce com a conversa              | Detalhe antigo pode sair do contexto                |

**Custo:** no máximo 6 chamadas ao modelo e 700 tokens de saída por turno, 30 mensagens por sessão, 10 por
minuto e um teto diário para a instalação (`AGENT_DAILY_TURNS`). As instruções fixas vão primeiro, para o
provedor reaproveitar o cache.

**Falhas:** o sistema de chamados cai de propósito. O chat tenta de novo com espera crescente e, se não
voltar, guarda o rascunho e avisa. Repetir não duplica: a chave de idempotência é o rascunho. Se o modelo
cair, a conversa continua salva e "Falar com um analista" funciona sem ele.

As decisões maiores estão em [docs/adr](docs/adr).

## Segurança

Sessão com token aleatório guardado só como hash, cookie `HttpOnly` e `SameSite=Strict`, CSP com nonce,
checagem de origem, limite de tentativas e autorização em cada rota. Chamado de outra pessoa responde igual a
chamado que não existe. Ver o [modelo de ameaças](docs/seguranca/modelo-de-ameacas.md) e o
[relatório do teste de intrusão](docs/seguranca/pentest/2026-12.md).

## Com mais tempo

1. Avaliar três modelos comerciais com os mesmos casos e escolher por acerto e custo.
2. Usar conversas reais, com consentimento, para ampliar os casos: 18 são poucos.
3. Entrar com o provedor de identidade da empresa em vez de senha própria.
4. Trocar a consulta periódica por eventos.
5. Busca por significado na central de ajuda. A atual é por palavras e basta para 8 artigos, não para 800.

## Telas

| Consulta de chamado                       | Console do analista                          |
| ----------------------------------------- | -------------------------------------------- |
| ![Consulta](docs/telas/chat-consulta.png) | ![Console](docs/telas/console-atendendo.png) |

Desenvolvido por [Fabrício Júnio](https://github.com/fabriciojunio). Direitos reservados: ver
[LICENSE](LICENSE).
