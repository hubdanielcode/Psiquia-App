# AGENTS.md — Guia de Arquitetura e Trabalho para Agentes (Psiquia)

Este documento é o ponto de entrada oficial para qualquer agente de IA (ou pessoa desenvolvedora) que trabalhe no repositório **Psiquia**.

## Arquitetura Oficial

O Psiquia adota um **Monólito Modular** dentro do Next.js App Router:

- `src/app/` — Rotas, layouts, Server Components, Route Handlers (`/api/*`) e composição de páginas.
- `src/modules/<dominio>/` — Domínios de negócio isolados (`appointments`, `patients`, `schedule`, `booking`, `clinical`, `billing`, `directory`, `integrations`, `assistant`, `admin`, `authentication`, `reviews`, `tax`).
- `src/shared/` — Contratos (`contracts/`), autenticação/autorização (`auth/`), banco (`database/`), erros (`errors/`), configuração (`config/`), agenda compartilhada (`schedule/`) e helpers transversais realmente reutilizados por múltiplos domínios.
- `src/actions/`, `src/lib/`, `src/components/` — Camadas legadas em migração incremental. **Não adicione novas regras de negócio diretamente nelas**; novos domínios ou extrações vão para `src/modules/` e `src/shared/`.

## Regras Inegociáveis (Resumo)

1. **Idioma**: Código interno, nomes de arquivos e símbolos em **inglês**; textos de UI e rotas públicas em **português (PT-BR)**.
2. **Fronteiras de dependência**: Uma Server Action **nunca** importa outra Server Action (nem tipos como `ActionResult` ou DTOs). Use `src/shared/contracts/` ou casos de uso de `src/modules/`.
3. **Autenticação e isolamento**: Toda operação protegida deriva `userId` da sessão no servidor e filtra queries por `userId` (nunca `findUnique` apenas por `id` vindo do cliente).
4. **Pure core testável**: Regras de decisão sem I/O ficam em funções puras (sem Prisma, sem `node:*`, sem `process.env`) e são testadas sem banco nem rede.
5. **Runner de testes real**: O comando oficial é `npm test` (`tsx --require ./test-setup.cjs --test src/lib/__tests__/*.test.ts`, usando `node:test`).
6. **Segurança e banco**: Nunca ler/commitar `.env*` reais. Qualquer nova tabela em `prisma/schema.prisma` precisa entrar em `prisma/rls-lockdown.sql`.
7. **Verificação obrigatória**: Antes de encerrar qualquer mudança, execute `npm run typecheck` e `npm test`.

## Onde Consultar

- Arquitetura geral: [`architecture/system-overview.md`](./architecture/system-overview.md)
- Decisões arquiteturais: [`architecture/architecture-decisions.md`](./architecture/architecture-decisions.md)
- Fronteiras dos módulos: [`architecture/module-boundaries.md`](./architecture/module-boundaries.md)
- Regras de dependência: [`architecture/dependency-rules.md`](./architecture/dependency-rules.md)
- Regras por tema: [`rules/`](./rules/)
- Procedimentos: [`skills/`](./skills/)
- Fluxos de trabalho: [`workflows/`](./workflows/)
- ADRs detalhados: [`../docs/adr/`](../docs/adr/)

> **Nota sobre `.agents/`**: As regras ativas de workspace carregadas automaticamente pelo editor continuam em `.agents/rules/` para não quebrar automações existentes. Este diretório `AI_CONTEXT/` consolida a arquitetura alvo e resolve contradições históricas (por exemplo, o runner de testes real `node:test` vs referências antigas a Vitest).
