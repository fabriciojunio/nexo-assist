# Homologação e Produção

| Branch        | Uso                                                  | Endereço                                                           | Banco                    |
| ------------- | ---------------------------------------------------- | ------------------------------------------------------------------ | ------------------------ |
| `homologação` | Recebe os commits e é validada antes da publicação   | `nexo-assist-homologacao.vercel.app` (acesso só para a equipe)     | Neon, `nexo-homologacao` |
| `produção`    | Branch padrão. Só recebe pull request de homologação | [nexo-assist-demo.vercel.app](https://nexo-assist-demo.vercel.app) | Neon, `nexo-producao`    |

O fluxo é `homologação` → pull request → `produção`. A branch `produção` é protegida: sem push direto e só com a
esteira verde.

Os dois ambientes usam o modelo simulado, sem chave de provedor, e só dados simulados. O serviço de chamados roda
embutido (`TICKETS_EMBEDDED=true`) e a demonstração recomeça quando o sistema volta a ser usado depois de 12 horas
(`DEMO_RESET_HOURS=12`).

Para voltar uma versão, promova a publicação anterior na Vercel. As tabelas só ganham colunas novas, então a versão
anterior continua funcionando com o banco atual.
