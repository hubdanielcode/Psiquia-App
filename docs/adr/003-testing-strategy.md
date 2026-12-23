# ADR-003: Testing Strategy (`node:test` as Official Runner)

- **Status**: Accepted
- **Date**: 2026-12-23

## Context

O repositório tinha duas configurações concorrentes: `package.json` executa `tsx --require ./test-setup.cjs --test src/lib/__tests__/*.test.ts` (412 testes passando), enquanto `vitest.config.js` e `vitest.setup.ts` existiam sem serem acionados por `npm test`.

## Decision

Manter `node:test` + `tsx` como runner oficial do Psiquia enquanto a suíte existente reside em `src/lib/__tests__/*.test.ts`. Não migrar 62+ arquivos de teste sem uma tarefa dedicada e nunca misturar `vitest` e `node:test`.

## Consequences

- Um único comando confiável (`npm test`) valida regressões reais.
- Documentação e agentes deixam de receber instruções contraditórias sobre qual runner usar.
