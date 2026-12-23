# ADR-004: Configuração compartilhada fora dos módulos de provedores

- **Estado:** Aceito
- **Data:** 23/12/2026

## Contexto

Algumas funções transversais da aplicação, como `getAppBaseUrl`, `loadUserScheduleGuard`, `mapScheduleConfigRow`, `formatReceiptNumber` e `isUserPro`, estavam próximas de implementações de provedores ou de módulos específicos. Um exemplo era `getAppBaseUrl`, que estava associado a `stripe.ts`, embora a URL-base seja utilizada por fluxos que não dependem do Stripe. Essa organização criava acoplamento artificial: consumidores precisavam importar um módulo de provedor para acessar uma capacidade compartilhada.

Além disso, configuração e regras compartilhadas precisam ter um ponto de propriedade estável, para que integrações como Stripe, Google Calendar, WhatsApp e funcionalidades internas consumam a mesma implementação sem depender umas das outras.

## Decisão

Helpers e capacidades transversais devem viver em `src/shared/`, fora dos módulos de provedores e dos domínios que apenas os consomem. Em particular:

- `getAppBaseUrl` fica em `@/shared/config/app-url`.
- `loadUserScheduleGuard` e `mapScheduleConfigRow` ficam na área compartilhada de agenda.
- `formatReceiptNumber` e `isUserPro` ficam na área compartilhada de billing quando forem políticas ou capacidades usadas por mais de um contexto, sem depender de um SDK de pagamento.
- Clientes e operações específicas de Stripe, Google, Meta ou outros fornecedores permanecem nos módulos de integração ou infraestrutura que os possuem.
- `shared` não deve se tornar um depósito genérico: uma função só deve entrar ali quando sua responsabilidade é realmente transversal e não pertence a um único domínio.

## Consequências

- Consumidores deixam de importar módulos de provedores apenas para obter helpers genéricos.
- A configuração compartilhada passa a ter uma única fonte de verdade, reduzindo divergências entre integrações.
- Os módulos de provedores podem evoluir ou ser substituídos sem arrastar funções transversais que não lhes pertencem.
- `shared` ganha responsabilidade arquitetural explícita e deve permanecer independente dos detalhes internos dos módulos de negócio.
- Ao adicionar uma nova função compartilhada, será necessário avaliar se ela é realmente transversal; caso contrário, deverá permanecer no módulo proprietário.
