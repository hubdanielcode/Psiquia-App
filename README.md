# Psiquia

O Psiquia é uma plataforma SaaS para profissionais de saúde mental. Reúne agenda de consultas, cadastro estruturado de pacientes, pacotes de sessões, recibos fiscais, diretório público de profissionais e integrações opcionais com Google Calendar, WhatsApp, Stripe e Gemini.

As regras do projeto estão em [`.agents/rules`](.agents/rules), e as instruções operacionais para agentes de IA estão em [`GEMINI.md`](GEMINI.md). Este README aponta para esses documentos em vez de duplicar seu conteúdo.

## Tecnologias

- Next.js 15 (App Router), React 19 e TypeScript.
- Prisma 7 com o adaptador `pg` no PostgreSQL do Supabase.
- Auth.js v5 (`next-auth` beta), com OAuth do Google e autenticação por e-mail/senha.
- Zod para validação; Tailwind CSS e shadcn/ui para a interface.
- Integrações opcionais: Stripe (cobrança), Google Calendar, Meta WhatsApp Cloud API, Gemini e Resend.

## Configuração inicial

Pré-requisitos: Node.js 20+, npm e um projeto PostgreSQL no Supabase. A aplicação também exige uma origem local HTTPS, pois os cookies seguros não são flexibilizados.

```bash
# Não execute scripts de instalação de pacotes antes de auditar a árvore de dependências.
npm install --ignore-scripts
cp .env.example .env
```

> **Execute scripts somente depois da auditoria.** `npm run dev`, `build` e `start` executam `node init` primeiro. Revise `init` e qualquer helper de editor em `.vscode/` antes da primeira execução: ambos foram identificados com um payload remoto ofuscado no histórico deste repositório.

Preencha `.env` com **valores exclusivos de desenvolvimento**. `APP_ENV` é obrigatório e deve ser `development`, `staging` ou `production`; um valor ausente ou inconsistente interrompe a inicialização. Cada ambiente deve ter seu próprio banco de dados e credenciais de provedores. Nunca coloque uma string de conexão ou segredo de produção em um arquivo local.

As variáveis de ambiente estão documentadas em [`.env.example`](.env.example). Os principais grupos são:

- `APP_ENV` (marcador obrigatório) e `VERCEL_ENV` (definido pela Vercel e obrigado a corresponder a `APP_ENV`).
- Banco de dados: `DATABASE_URL` (pooler de runtime) e `DIRECT_URL` (Prisma CLI), apontando para o mesmo projeto, além do certificado raiz do Supabase em `src/prisma/prod-ca-2021.crt`, `DATABASE_SSL_CA_PATH` ou `DATABASE_SSL_CA` para TLS verificado.
- Autenticação: `AUTH_SECRET`, `AUTH_URL`, `AUTH_TRUST_HOST`, `NEXT_PUBLIC_APP_URL`.
- Integrações opcionais: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OAUTH_STATE_SECRET`, `STRIPE_*`, `GEMINI_API_KEY`, `WHATSAPP_*`, `RESEND_API_KEY`, `EMAIL_FROM`.
- Segurança: `CLINICAL_NOTES_ENCRYPTION_KEY`, `CRON_SECRET`, `ADMIN_EMAILS` (acesso administrativo à moderação de documentos CRP em `/admin/crp`).

### Prisma e banco de dados

O schema, as migrações, o SQL de RLS e o cliente gerado ficam em `src/prisma/`. O arquivo `prisma.config.ts`, na raiz, aponta explicitamente para os caminhos dentro de `src/`.

Gere o cliente Prisma e, em desenvolvimento, aplique o schema conforme o fluxo de banco adotado pelo projeto:

```bash
npx prisma generate
npx prisma migrate dev
```

Não existem scripts `db:push` ou `db:generate` no `package.json`: os comandos do Prisma são executados diretamente via `npx`. Para staging e produção, use o fluxo de migração apropriado e confirme explicitamente o ambiente-alvo antes de qualquer operação. Não execute comandos destrutivos sem autorização.

## Comandos

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Inicia o servidor de desenvolvimento. |
| `npm run build` | Gera o cliente Prisma e compila a aplicação. |
| `npm run start` | Inicia a aplicação compilada. |
| `npm run typecheck` | Executa o compilador TypeScript sem emitir arquivos. |
| `npm run test` | Executa os testes com o executor do Node.js por meio de `tsx`. |
| `npm run test:coverage` | Executa os testes com cobertura experimental do Node.js. |
| `npm run lint` | Executa o ESLint com a configuração flat (`eslint.config.mjs`). |

## Uso

Inicie a aplicação e abra a origem local configurada:

```bash
npm run dev
```

Antes de criar um commit, execute:

```bash
npm run test
npm run typecheck
npm run lint
```

Para adicionar uma funcionalidade CRUD vinculada ao usuário (modelo Prisma, schema Zod, Server Actions, interface do painel e testes), utilize a skill `add-crud-feature` em [`.agents/skills`](.agents/skills). Para adicionar testes a uma nova função utilitária, schema ou correção, utilize `add-unit-test`. Os testes usam dados fictícios evidentes e domínios `example.test`; não leem o `.env` real nem se conectam ao banco de dados.

## Arquitetura

O código segue a arquitetura de Monólito Modular documentada em [`docs/adr`](docs/adr/) e nas regras numeradas em [`.agents/rules`](.agents/rules):

- **`src/app`** — páginas e layouts do App Router, Route Handlers (`src/app/api`) e boundaries de erro. Os pontos de entrada autenticam, validam, delegam e respondem.
- **`src/actions`** — Server Actions. Cada exportação de um arquivo `"use server"` é um ponto de entrada público e retorna `ActionResult` ou um DTO de leitura.
- **`src/modules`** — módulos de negócio. Cada módulo é proprietário de suas regras e casos de uso e utiliza as camadas `domain`, `application`, `infrastructure` e `presentation` somente quando elas forem necessárias.
- **`src/shared`** — contratos, configuração e capacidades realmente transversais, como banco de dados, segurança, logging e agenda compartilhada.
- **`src/lib`** — biblioteca interna de recursos genéricos e independentes dos domínios, como utilitários, validações primitivas e ferramentas técnicas.
- **`src/components`** — componentes de interface compartilhados. Componentes específicos de um domínio devem ficar no módulo correspondente quando aplicável.
- **`public/images`** — imagens e documentos de referência usados pela aplicação; os ícones ficam em `public/images/icons/`.
- **`src/prisma`** — schema, migrações, SQL de RLS, certificados necessários e cliente Prisma gerado em `src/prisma/generated/`.
- **`.agents/rules`** — regras numeradas do projeto (segredos, sessões, tratamento de erros, arquitetura, testes, isolamento de ambientes, documentação etc.).
- **`.agents/skills`** e **`.agents/workflows`** — procedimentos documentados para tarefas recorrentes.

### Fluxo de uma requisição

1. Uma página ou Route Handler em `src/app` recebe a requisição e a encaminha ao ponto de entrada apropriado.
2. A camada de apresentação autentica, valida a entrada e chama um caso de uso em `application`.
3. A camada de aplicação coordena o caso de uso e utiliza regras de `domain`; contratos de infraestrutura são implementados por adaptadores em `infrastructure`.
4. Falhas inesperadas são registradas uma única vez com campos seguros e traduzidas para uma mensagem em português; resultados esperados são retornados como valores.
5. Textos de erro persistidos devem usar códigos de um conjunto fechado e só são convertidos em mensagens quando apresentados.

Segredos, sessões, credenciais e mensagens de erro são tratados conforme as Regras 03, 04, 06 e 07. Consulte essas regras antes de alterar qualquer uma dessas áreas.
