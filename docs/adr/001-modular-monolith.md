# ADR-001: Arquitetura de Monolito Modular

- **Estado:** Aceito
- **Data:** 23/12/2026

## Contexto

O Psiquia cresceu para mais de 200 arquivos TypeScript, 21 modelos Prisma e 19 arquivos de Server Actions com responsabilidades misturadas em `src/actions/` e `src/lib/`. A adoção de microsserviços adicionaria complexidade operacional desnecessária para o estágio e as necessidades atuais do produto.

## Decisão

Adotar um **Monolito Modular** dentro do Next.js App Router:

- `src/modules/<domínio>/` para os domínios de negócio, com `README.md` e somente as subcamadas que tiverem responsabilidade real.
- `src/shared/` para contratos, configuração, erros, autenticação, agenda compartilhada e capacidades transversais.
- `src/actions/` mantido como camada fina de entrada (`"use server"`).

## Consequências

- Fronteiras de responsabilidade mais claras para desenvolvedores e agentes de IA.
- Regras de negócio podem ser testadas sem banco de dados nem HTTP.
- A migração pode ocorrer incrementalmente, sem reescrever o projeto inteiro.
- O monolito continua sendo implantado como uma única aplicação, sem custos operacionais de comunicação entre serviços.
