
## Correções (mesmo dia)
- Itens 1 a 7 corrigidos; prints de depois em `depois/`.
- Next.js 16.4.0 → 16.4.6 (fixado em `~16.4.6`) e zod → 4.6.7.
- Restam alertas de `npm audit` em dependências indiretas (cross-spawn só
  no Windows, effect/fast-uri via ferramentas do Prisma); não afetam o
  código que roda no servidor de forma exposta e exigiriam trocar a versão
  do Prisma — deixados de fora de propósito.
- Item 8 (tela /clientes) aguarda decisão do dono.
