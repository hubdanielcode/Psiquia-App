# Rules — Testing (Psiquia)

- **Runner oficial**: `node:test` executado via `tsx --require ./test-setup.cjs --test src/lib/__tests__/*.test.ts` (`npm test`).
- **Nota**: os arquivos legados `vitest.config.js` e `vitest.setup.ts` foram removidos na Fase 5; nunca misture `vitest` com `node:test`.
- Novos testes unitários ficam em `src/lib/__tests__/*.test.ts`, usam imports relativos, `node:test` e `node:assert/strict`, sem acesso a banco real nem rede.
- Sempre teste regras puras diretamente (feliz, bordas, entradas inválidas e falha).
- Nunca apague, pule (`skip`) ou afrouxe testes existentes para fazer uma mudança passar.
