# Skill: Create Tests

1. Use `node:test` e `node:assert/strict` em `src/lib/__tests__/<modulo>.test.ts`.
2. Importe com caminhos relativos; não dependa de banco real, rede ou chaves de API.
3. Cubra caminho feliz, valores de borda (UTC-3, centavos BRL, strings vazias/`null`, CPF, E.164) e falhas esperadas.
4. Execute `npm test` para confirmar que o novo teste entra no glob `src/lib/__tests__/*.test.ts`.
