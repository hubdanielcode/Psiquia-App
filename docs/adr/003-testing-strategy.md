# ADR-003: Estratégia de testes (`node:test` como executor oficial)

- **Estado:** Aceito
- **Data:** 23/12/2026

## Contexto

O repositório tinha duas configurações concorrentes: `package.json` executava `tsx --require ./test-setup.cjs --test src/lib/__tests__/*.test.ts`, mantendo a suíte de testes dentro da biblioteca, enquanto `vitest.config.js` e `vitest.setup.ts` existiam sem serem acionados pelo comando oficial. Isso criava ambiguidade sobre qual executor deveria ser usado e mantido.

## Decisão

Manter `node:test` + `tsx` como executor oficial do Psiquia e manter os testes fora de `src/lib`, em uma pasta `tests/` na raiz do projeto. Os testes são organizados por assunto, sem misturar responsabilidades de teste com a biblioteca de código reutilizável. Não misturar `vitest` e `node:test` na mesma suíte.

O comando oficial documentado é `npm run test`.

## Consequências

- Um único comando (`npm run test`) executa a suíte oficial.
- A documentação e as instruções para agentes deixam de receber orientações contraditórias.
- Uma eventual migração para Vitest deverá ser planejada e executada como mudança própria, incluindo a conversão dos testes e remoção da configuração antiga.
