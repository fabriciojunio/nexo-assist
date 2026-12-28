# Instalar em uma empresa

A demonstração usa pessoas, chamados e artigos inventados. Para uso de verdade, um arquivo com os dados da
empresa troca tudo isso: a instalação começa sem contas, sem conversas e sem chamados.

## 1. Preparar

```bash
npm install
npm run setup
cp empresa/exemplo.json empresa/empresa.json
```

Edite `empresa/empresa.json`. O Git ignora esse arquivo, então ele fica só no servidor.

| Campo            | Para que serve                                                                         |
| ---------------- | -------------------------------------------------------------------------------------- |
| `name`           | Nome na tela de entrada e na apresentação do agent                                     |
| `emailExample`   | Exemplo que aparece no campo de e-mail                                                 |
| `supportContact` | Como pedir ajuda sem conseguir entrar                                                  |
| `articles`       | Central de ajuda: o agent só responde dúvida de uso com o que estiver aqui             |
| `appliesTo`      | Sistemas em que o artigo vale, iguais aos do cadastro da pessoa. Vazio vale para todos |

## 2. Configurar o `.env`

```bash
COMPANY_FILE=empresa/empresa.json
DEMO_ACCESS=false
DEMO_RESET_MINUTES=0
APP_URL=https://atendimento.suaempresa.com.br
DATABASE_URL=                  # vazio usa SQLite; em mais de um servidor, use PostgreSQL
AGENT_MODEL=simulado           # ou provedor/modelo, com AGENT_API_KEY
```

O chat recusa a partida com `DEMO_ACCESS` ou limpeza automática ligados. Um banco que já foi da demonstração
também é recusado, e o contrário vale: apagar `COMPANY_FILE` não transforma o banco da empresa em demonstração.

## 3. Subir e criar as contas

```bash
npm run build && npm start     # ou: docker compose up --build -d

npm run contas -- adicionar --email maria@suaempresa.com.br --nome "Maria Lopes" \
  --area Fiscal --sistema "Windows 11" --papel funcionario
npm run contas -- listar
```

A senha provisória aparece uma única vez. A pessoa troca em **Meu perfil** e o analista, pelo ícone de chave no
console. `senha` gera outra e `bloquear` encerra o acesso sem apagar o histórico. No Docker, o comando é
`docker compose exec web node /app/scripts/contas.ts listar`.

## 4. Antes de liberar para todos

- **HTTPS.** Coloque um proxy com certificado na frente da porta 3000. Com `https` em `APP_URL`, o cookie e os
  cabeçalhos ficam mais restritos.
- **Modelo.** O simulado segue regras de texto e não manda nada para fora. Com modelo externo, a mensagem, o nome,
  a área e os chamados da pessoa saem da empresa: precisa de contrato de tratamento de dados (LGPD) ou de um
  modelo próprio, com `AGENT_BASE_URL`. Rode `npm run evals` com o modelo escolhido antes de ligar.
- **Cópia do banco.** Com SQLite, copie a pasta `data` com o sistema parado. Com PostgreSQL, use `pg_dump`.
- **Chamados.** O serviço em `services/tickets` já guarda e numera os chamados. Para usar a ferramenta que a
  empresa tem, implemente as mesmas rotas HTTP e aponte `TICKETS_URL`: o chat não muda.
- **Regras.** Prioridade, prazo e horário de atendimento (8h às 18h, dias úteis) ficam em `packages/core`.
