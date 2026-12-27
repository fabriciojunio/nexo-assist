# 0004: SQLite na máquina, PostgreSQL na versão publicada

**Situação:** aceita em 27/12/2026. Substitui a primeira versão, que usava só SQLite e limites em memória.

**Contexto.** Quem avalia precisa rodar com um comando, sem instalar banco. Já a versão publicada roda em
funções que ligam e desligam sozinhas, sem disco e às vezes com mais de uma instância.

**Decisão.** Uma interface pequena (`packages/database`) com os dois bancos e o mesmo SQL. Sem `DATABASE_URL`, o
projeto usa `node:sqlite`. A trava por conversa e os limites de uso ficam em tabelas, não na memória. Não há
transação na interface: o que precisa ser indivisível cabe em um comando só, como `UPDATE ... WHERE state = ?`.

**Consequências.** As mesmas regras valem com uma ou várias instâncias, e a esteira roda os testes nos dois
bancos. O preço é usar só SQL comum aos dois e aceitar número de chamado pulado quando um pedido se repete. O
módulo do SQLite ainda é experimental no Node 22. Senhas usam scrypt com os parâmetros da OWASP porque o Argon2
exigiria um binário nativo.
