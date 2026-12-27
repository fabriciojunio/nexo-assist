# 0004: SQLite do Node e limites em memória

**Situação:** aceita em 27/12/2026.

**Contexto.** O estado precisa sobreviver ao reinício e o projeto precisa subir com um comando.

**Decisão.** `node:sqlite` com WAL, um banco para o chat e outro para os chamados. Limites de uso e trava por
conversa ficam na memória do processo.

**Consequências.** Nada para instalar. Só funciona com uma instância do chat: com duas, a trava e os limites
iriam para o Redis e o banco para o PostgreSQL. O módulo ainda é marcado como experimental no Node 22. Senhas
usam scrypt com os parâmetros da OWASP porque o Argon2 exigiria um binário nativo.
