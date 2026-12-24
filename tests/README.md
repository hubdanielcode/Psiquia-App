# Testes do Psiquia

A suíte automatizada fica fora de `src/lib`, na raiz do projeto. Assim, a biblioteca interna contém apenas código reutilizável, enquanto os testes permanecem organizados como parte da verificação do sistema.

## Execução

```bash
npm run test
```

Para incluir cobertura:

```bash
npm run test:coverage
```

O executor oficial é `node:test` com `tsx`. O teste de integração em `tests/integration/` é condicional e só acessa o banco quando `RUN_DB_INTEGRATION=1` estiver configurado, além de exigir `QA_INTEGRATION_DATABASE_URL` apontando para o ambiente de desenvolvimento esperado.
