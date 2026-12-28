# Modelo de ameaças

**O que proteger:** chamados e conversas de cada funcionário, contas, o sistema de chamados e o gasto com o
modelo. **Fronteiras:** navegador e chat; chat e modelo; chat e serviço de chamados.

| Ameaça (STRIDE)                            | Defesa                                                                                  | Prova        |
| ------------------------------------------ | --------------------------------------------------------------------------------------- | ------------ |
| Entrar na conta de outra pessoa (S)        | scrypt, 5 tentativas em 15 minutos, resposta igual para conta inexistente               | PT-07        |
| Roubar ou reaproveitar sessão (S)          | Token de 256 bits, só o hash no banco, `HttpOnly`, `SameSite=Strict`, encerramento real | PT-05, PT-06 |
| Outro site agir em nome da pessoa (T)      | Origem conferida em toda requisição que muda estado                                     | PT-04        |
| Injeção de SQL ou de HTML (T)              | Consultas parametrizadas, validação por esquema, React sem HTML bruto, CSP com nonce    | PT-08 a 10   |
| Instrução maliciosa na mensagem (T, E)     | Agent sem ferramenta de escrita. O dono do chamado vem da sessão, nunca do modelo       | PT-13        |
| Negar que pediu um chamado (R)             | Rascunho, confirmação e ação ficam gravados com data                                    | Testes       |
| Ver chamado ou rascunho alheio (I)         | Busca sempre com o dono. Resposta igual à de registro inexistente                       | PT-03        |
| Segredo ou texto da conversa no log (I)    | Campos sensíveis ocultos por nome. Erro genérico na tela                                | Testes       |
| Gastar o orçamento do modelo (D)           | Limites por minuto, sessão e dia. Teto de chamadas e tokens por turno                   | Testes       |
| Funcionário virar analista (E)             | Papel conferido em cada rota e página                                                   | PT-02        |
| Conta pública em dado de verdade (S, I)    | `COMPANY_FILE` recusa os recursos de demonstração, e o banco recusa trocar de uso       | Testes       |
| Senha provisória vazar (S)                 | Aparece uma vez para o administrador, e a troca encerra as outras sessões               | Testes       |
| Falar direto com o serviço de chamados (E) | Token entre serviços, porta só local e rede interna no Docker                           | PT-12        |

## Riscos aceitos

- **Dados vão ao provedor do modelo.** Com modelo externo, a mensagem, o nome, a área e os chamados da
  pessoa saem da empresa. Em produção exige contrato de tratamento de dados (LGPD) ou modelo próprio.
- **Bloqueio de conta por terceiro.** Quem souber o e-mail consegue travar a entrada por 15 minutos.
- **Contas de demonstração com senha pública.** Só para avaliação, com dados simulados. Os botões de acesso de
  teste dependem de `DEMO_ACCESS`, desligado por padrão.
