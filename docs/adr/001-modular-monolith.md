# ADR-001: Modular Monolith Architecture

- **Status**: Accepted
- **Date**: 2026-12-23

## Context

O Psiquia cresceu para mais de 200 arquivos TypeScript, 21 modelos Prisma e 19 arquivos de Server Actions com responsabilidades misturadas em `src/actions/` e `src/lib/`. Microserviços adicionariam complexidade operacional desnecessária.

## Decision

Adotar um **Monólito Modular** dentro do Next.js App Router:

- `src/modules/<domain>/` para domínios de negócio (com `README.md` e apenas as subcamadas que têm responsabilidade real).
- `src/shared/` para contratos, configuração, erros, auth, agenda compartilhada e utilitários transversais.
- `src/actions/` mantido como adaptador fino de entrada (`"use server"`).

## Consequences

- Fronteiras claras para humanos e agentes de IA.
- Regras de negócio podem ser testadas sem banco nem HTTP.
- Migração ocorre de forma incremental, sem reescrever o projeto inteiro.
