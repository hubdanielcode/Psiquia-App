# Organização de arquivos e recursos do projeto

Este documento registra a organização física adotada para recursos públicos, documentos de QA e Prisma. Ele complementa os ADRs e o README da raiz.

## Recursos públicos

```text
public/
├── images/
│   ├── documentos/
│   │   ├── crp_ficticio.png
│   │   ├── rg_ficticio.png
│   │   └── README.md
│   ├── icons/
│   │   ├── agenda-icon.png
│   │   ├── apple-touch-icon.png
│   │   ├── icon-192.png
│   │   ├── icon-192.svg
│   │   ├── icon-512.png
│   │   ├── icon-512.svg
│   │   ├── icon-maskable-512.png
│   │   └── psiquia-icon.png
│   └── testimonials/
└── sw.js
```

- Os ícones foram movidos de `public/icons/` para `public/images/icons/`.
- Os caminhos públicos foram atualizados no layout, manifesto PWA, banner de instalação e service worker. Portanto, os endereços públicos dos ícones agora começam com `/images/icons/`.
- `scratch_qa/` foi movida para `public/images/documentos/`. Os arquivos são exemplos fictícios para QA e não representam documentos reais. Não devem ser associados a pessoas reais nem usados em produção como documentos válidos.

## Prisma

```text
src/prisma/
├── generated/
│   └── prisma/
├── migrations/
├── prod-ca-2021.crt
├── rls-lockdown.sql
└── schema.prisma

prisma.config.ts
```

- O diretório `prisma/` da raiz foi movido para `src/prisma/`.
- O cliente gerado foi movido de `src/generated/prisma/` para `src/prisma/generated/prisma/`.
- O generator do `schema.prisma` usa `output = "./generated/prisma"`, relativo ao próprio schema.
- Imports TypeScript do cliente gerado usam `@/prisma/generated/prisma/client`.
- `prisma.config.ts` aponta para `src/prisma/schema.prisma` e `src/prisma/migrations`.
- O certificado raiz do Supabase permanece em `src/prisma/prod-ca-2021.crt`; o fallback em `src/shared/database/prisma.ts` acompanha esse caminho. `DATABASE_SSL_CA_PATH` continua podendo sobrescrever o caminho.
- `src/prisma/rls-lockdown.sql` continua sendo o SQL de referência para habilitar RLS e revogar privilégios das tabelas. Alterações no schema devem ser acompanhadas da revisão desse arquivo.

### Comandos Prisma

Os scripts `db:push` e `db:generate` foram removidos do `package.json`. Use os comandos da CLI diretamente:

```bash
npx prisma generate
npx prisma migrate dev
```

`npx prisma migrate dev` é apropriado para o fluxo de desenvolvimento com histórico de migrações. Como o projeto anteriormente não mantinha uma pasta de migrações, **não execute esse comando diretamente contra um banco existente sem antes estabelecer e conferir o baseline**. Para um banco já criado e atualizado por `db push`, compare o schema real com `src/prisma/schema.prisma`, gere o baseline apropriado e marque a migração inicial como aplicada somente depois de verificar que os estados correspondem. Nunca use `migrate reset` em um banco com dados que devam ser preservados.

## Rota de ativação profissional

A rota legada `src/app/(main)/activate-psychologist/` foi removida. Ela continha somente um redirect para `/ativar-psicologo`, que permanece como rota oficial. O componente `activate-psychologist-client.tsx` foi preservado porque é utilizado pela rota oficial.

## Testes

O comando padronizado na documentação e nos scripts auxiliares é `npm run test`. O script `test` do `package.json` continua usando `tsx` com o executor nativo `node:test`; a alteração não troca o executor nem modifica a suíte.
