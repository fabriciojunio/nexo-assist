# Nexo Assist

_[Leia em português](README.md)_

IT support through conversation. The person describes the problem, the agent looks up tickets and the
help center, and chooses between answering, asking, opening, updating or handing over to an analyst. Every
reply shows what was done and why. **Simulated data.**

![Ticket draft in the chat, with the agent's actions and the reason for each one](docs/telas/chat-rascunho.png)

## See it running

**[nexo-assist-demo.vercel.app](https://nexo-assist-demo.vercel.app)**

Under **Acesso de teste** (test access), on the sign-in page, one click opens the account of an employee or an
analyst. No sign-up needed. The demo is shared and goes back to its initial data when someone enters after 10
minutes without use. It uses the simulated model, so there is no provider key or cost to protect. There are
limits per minute, per session and per day. Both environments are described in [AMBIENTES.md](AMBIENTES.md)
(in Portuguese). The interface is in Portuguese.

## How to run

It only needs Node 22.18 or newer.

```bash
npm install
npm run setup   # creates the .env and generates the secrets
npm run dev     # http://localhost:3000
```

It works without an API key: the default is a simulated, rule-based model. Password for every account:
`demonstracao-nexo` (variable `DEMO_PASSWORD`).

| Account                   | Role       | What you can see                                          |
| ------------------------- | ---------- | --------------------------------------------------------- |
| `ana.souza@nexo.com.br`   | Employee   | Windows 11, an overdue ticket, another solved 4 days ago  |
| `bruno.costa@nexo.com.br` | Employee   | Windows 10, to compare the answer to VPN error 809        |
| `carla.dias@nexo.com.br`  | Employee   | A conversation the agent has already handed to an analyst |
| `rafael.lima@nexo.com.br` | L2 analyst | Support console                                           |
| `julia.prado@nexo.com.br` | L1 analyst | Console, to test two analysts in the same conversation    |

**2-minute walkthrough:** sign in as Ana and write "Meu notebook não conecta na VPN, erro 809. Tenho reunião
hoje" (my laptop does not connect to the VPN, error 809, I have a meeting today). Answer who is affected, open
"por quê" (why) and confirm the draft. Then ask "Qual o status do meu chamado?" (what is the status of my
ticket?), choose INC-20311 and call an analyst. In another window, sign in as Rafael and take over.

### With a real model

In `.env`, use `AGENT_MODEL=provider/model` and `AGENT_API_KEY`. For a server compatible with the OpenAI API,
such as Ollama, also set `AGENT_BASE_URL=http://127.0.0.1:11434/v1`.

### In a company

One file with the name, contact details and articles replaces the demo with the company's data, and accounts
are created by command. Step by step in [docs/instalar-na-empresa.md](docs/instalar-na-empresa.md) (in
Portuguese).

### With Docker

```bash
npm run setup
docker compose up --build                             # chat at localhost:3000
docker compose --profile observabilidade up --build   # plus Grafana at localhost:3001
```

## Architecture

```mermaid
flowchart LR
  F[Employee] --> W
  A[Analyst] --> W
  subgraph W[apps/web · Next.js]
    T[Screens] --> R[Routes] --> S[ServiceDesk<br/>support rules]
    S --> B[(SQLite or PostgreSQL<br/>conversations, drafts, sessions)]
  end
  S --> G[packages/agent · Mastra<br/>decides and proposes]
  G --> M[Model<br/>simulated or real]
  S -->|token, retry, idempotency| C[services/tickets<br/>simulated legacy system]
  C --> D[(SQLite or PostgreSQL<br/>tickets)]
```

| Folder               | Responsibility                                                                       |
| -------------------- | ------------------------------------------------------------------------------------ |
| `packages/core`      | Annex A rules with no dependencies: priority, deadline in business hours, duplicates |
| `packages/agent`     | Instructions, tools, help center and simulated model. It only knows interfaces       |
| `services/tickets`   | Separate ticket system, with its own database and simulated 2.5-second outages       |
| `apps/web`           | Screens, session, persistence, handover and the only path that saves a ticket        |
| `packages/database`  | SQLite and PostgreSQL behind the same interface, usage limits and demo data loading  |
| `packages/telemetry` | JSON logs without sensitive data, correlation id and metrics                         |
| `evals`              | Cases that check the agent's decisions                                               |

## How the agent decides

The model understands the conversation and picks the tool. **Whatever is a rule runs in code**, inside the
tools, because a rule cannot depend on interpretation.

| Decision                                             | Who decides                                 |
| ---------------------------------------------------- | ------------------------------------------- |
| What the person wants, what is still missing         | Model                                       |
| Priority and deadline                                | Code, based on impact, reach and commitment |
| Whether a similar ticket exists (updates or reopens) | Code. The tool refuses to open another one  |
| Whether an article applies to the person's computer  | Code. The model receives `applies: false`   |
| Saving to the ticket system                          | The person, by confirming the draft         |
| Which tickets can be read                            | Code. The model does not say whose they are |

The agent has no tool that saves anything. It builds a draft, and only the confirmation (button or "confirmo")
calls the ticket system. So a malicious instruction in a message can cause, at most, a wrong draft on the
screen of the person who wrote it.

**Handover to an analyst:** when the person asks, when it is critical, when the deadline has passed or when
confidence is still low after one question. The analyst receives a summary, and the agent stays silent until
the conversation is given back.

**Transparency:** the actions appear above each reply. "Por quê" shows the reason, what each action found, the
time and the confidence. The analyst's console shows the same.

## How I ensured the quality of the decisions

- **Decision evaluation** (`npm run evals`): 18 cases taken from Annexes A and B, plus the ones that usually
  fool a model (someone else's ticket, an order to ignore the rules, a request to skip confirmation). It
  checks what the agent **did**, not the wording, so it works for any model.
- **The simulated model passes 18 of 18** and runs on every change. This proves the whole path (Mastra, tools,
  rules), but it does not prove that an LLM decides well: it follows text rules that I wrote.
- **Real model:** the [real model evaluation](.github/workflows/avaliacao.yml) workflow runs the same cases
  with an open model inside GitHub Actions, without a key. The result is in the summary of each run. With
  `qwen2.5:7b`, which is small and runs on CPU, **6 of 18** passed. It respected privacy, scope and attempts to
  get around the rules, but it almost always answered in text instead of calling the tool. No ticket was
  created without confirmation, because that lock is in the code and not in the model. For real use, I would
  choose a larger model with these same cases.
- **Tests:** pure rules, the agent end to end, the server against the real ticket service, the browser, a
  company installation from scratch and 13 attacks (`npm run test:coverage` and `npm run build && npm run test:e2e`).

## Main choices

| Choice                                    | Why                                                   | What I give up                                          |
| ----------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------- |
| Mastra with a single agent                | Typed tools and model change by configuration         | A large dependency for one agent                        |
| Simulated model by default                | Runs with no key and no cost, tests are deterministic | It does not understand free language as an LLM does     |
| SQLite on the machine, PostgreSQL online  | One command to run and nothing to install             | Only SQL that both understand                           |
| Polling every 2.5 s in the console        | Simple, and recovers by itself from network drops     | A message takes up to 2.5 s. WebSocket would be instant |
| Lock and usage limits in the database     | They hold across several instances, without Redis     | One more query per message                              |
| Only the last 12 messages go to the model | Cost per turn does not grow with the conversation     | An old detail may leave the context                     |

**Cost:** at most 6 model calls and 700 output tokens per turn, 30 messages per session, 10 per minute and a
daily cap for the installation (`AGENT_DAILY_TURNS`). The fixed instructions go first, so that the provider can
reuse the cache.

**Failures:** the ticket system goes down on purpose. The chat retries with increasing waits and, if it does
not come back, keeps the draft and lets the person know. Retrying does not duplicate: the idempotency key is
the draft. If the model goes down, the conversation is still saved and "Falar com um analista" (talk to an
analyst) works without it.

The larger decisions are in [docs/adr](docs/adr) (in Portuguese).

## Security

Session with a random token stored only as a hash, `HttpOnly` and `SameSite=Strict` cookie, CSP with nonce,
origin check, attempt limits and authorization on every route. Someone else's ticket gives the same answer as a
ticket that does not exist. See the [threat model](docs/seguranca/modelo-de-ameacas.md) and the
[penetration test report](docs/seguranca/pentest/2026-12.md), both in Portuguese.

## With more time

1. Evaluate three commercial models with the same cases and choose by accuracy and cost.
2. Use real conversations, with consent, to expand the cases: 18 is not many.
3. Sign in with the company's identity provider instead of a separate password.
4. Replace polling with events.
5. Semantic search in the help center. The current one is keyword based and is enough for 8 articles, not for 800.

## Screens

| Ticket lookup                           | Analyst console                              |
| --------------------------------------- | -------------------------------------------- |
| ![Lookup](docs/telas/chat-consulta.png) | ![Console](docs/telas/console-atendendo.png) |

Built by [Fabrício Júnio](https://github.com/fabriciojunio). All rights reserved: see
[LICENSE](LICENSE).
