# Organização interna dos módulos

O Psiquia utiliza um monólito modular. Cada módulo é dono de um contexto de negócio; as camadas abaixo são aplicadas conforme a complexidade real do contexto, sem criar diretórios vazios por convenção.

## `domain`

Modelo e regras de negócio independentes de framework e I/O: entidades, value objects, aggregates, domain services, policies, domain events, erros de domínio e contratos de repositório quando o domínio precisar deles.

Não importa Next.js, React, Prisma, SDKs externos, `server-only`, `node:*` ou variáveis de ambiente.

## `application`

Casos de uso e coordenação: use cases, comandos, queries, DTOs de entrada/saída, application services e ports necessários para falar com infraestrutura ou outros contextos.

Orquestra o domínio; não contém detalhes de persistência nem código de interface.

## `infrastructure`

Implementações técnicas: repositórios Prisma, clients de provedores, adapters de ports, integração com APIs, filas, arquivos, criptografia e mappers de persistência.

Implementa contratos consumidos pelas camadas internas. O domínio não conhece essas implementações.

## `presentation`

Adaptadores de entrada/saída: Server Actions quando pertencentes ao módulo, Route Handlers/controllers, schemas de entrada, componentes, hooks e view models específicos do módulo.

Valida formato e traduz protocolo; não é dona das regras de negócio.

## `shared`

Capacidades transversais da aplicação que não pertencem a um único domínio: database, configuração, logging/observabilidade, segurança transversal, contratos realmente compartilhados, localização e tratamento genérico de erros.

Não deve virar uma pasta de conveniência para regras de negócio.

## `lib`

Biblioteca técnica interna sem conhecimento da aplicação: primitivas de strings/números/arrays/objects, validações genéricas, funções puras e pequenas bibliotecas independentes. Não deve importar `modules`, `shared`, Next.js, Prisma ou provedores.

## Direção de dependências

`presentation -> application -> domain`.

`infrastructure` implementa ports definidos por `application` (ou contratos apropriados do domínio) e é conectada por composição na borda. `domain` não depende das outras camadas. Módulos não devem importar arquivos internos uns dos outros; integrações entre contextos devem ocorrer por contratos públicos e operações de aplicação.
