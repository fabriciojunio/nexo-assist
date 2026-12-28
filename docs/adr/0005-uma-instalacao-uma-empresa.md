# 0005: Uma instalação, uma empresa

**Situação:** aceita em 27/12/2026.

**Contexto.** O projeto nasceu como demonstração, com contas de senha pública. Usar numa empresa pedia trocar
nome, artigos e pessoas no código, e um descuido deixaria uma conta pública no meio de dados de verdade.

**Decisão.** Um arquivo (`COMPANY_FILE`) traz os dados da empresa. Com ele, nada da demonstração é criado. O banco
guarda para que foi aberto e recusa o outro uso. As contas nascem por linha de comando, com senha provisória que a
pessoa troca. Cada empresa tem a própria instalação e o próprio banco.

**Consequências.** Não existe caminho em que dado de duas empresas se encontre, e a demonstração continua sendo um
comando. O preço é uma instalação por empresa e o cadastro à parte, sem o provedor de identidade dela.
