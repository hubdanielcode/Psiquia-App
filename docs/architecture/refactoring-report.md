# Relatório de refatoração arquitetural

## O que foi feito nesta versão

- Implementações específicas de domínio foram retiradas da raiz de `src/lib` e realocadas para os módulos proprietários ou para `src/shared`.
- Imports dos consumidores e dos testes foram atualizados para os caminhos canônicos.
- A fachada agregadora `src/lib/validations.ts` foi removida; schemas de entrada permanecem em `presentation/schemas` nos módulos responsáveis.
- `src/lib` foi reduzida a recursos técnicos genéricos: utilitários puros, primitivas de validação e geração genérica de QR Code.
- `src/lib/utils.ts` foi incorporado a `src/lib/utils/cn.ts`, exportado pelo barrel `src/lib/utils/index.ts`.
- As primitivas de validação ficam diretamente em `src/lib/validations/primitives/{array,number,object,string}.ts`. O diretório `primitives` não possui `index.ts`; `src/lib/validations/index.ts` exporta cada arquivo diretamente.
- Os READMEs dos domínios foram mantidos em português e receberam espaçamento entre itens para facilitar a leitura.

## Estado atual de `lib`

A raiz de `src/lib` não contém mais implementações de negócio nem fachadas de compatibilidade. Permanecem `qr-code.ts`, os diretórios `utils/` e `validations/`, e os testes ficam na pasta `tests/` na raiz do projeto, fora da biblioteca.

## Compatibilidade e imports

Os consumidores foram migrados para os caminhos canônicos. Foi executada uma verificação estática de imports TypeScript/TSX: 1.567 referências analisadas, nenhuma referência local sem resolução. Também foi feita uma busca específica por imports do diretório `primitives` como módulo/barrel: nenhum resultado.

## Verificações e limites

- A integridade dos caminhos locais de imports foi verificada por script; isso não substitui o compilador TypeScript.
- A instalação completa das dependências não foi concluída no ambiente de execução. Portanto, `npm run typecheck`, ESLint, `npm run test` e `npm run build` não foram executados nesta etapa.
- Antes de considerar a refatoração pronta para produção, executar `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test` e `npm run build` em ambiente com acesso ao registry e às variáveis/serviços exigidos.

## Inventário das implementações transferidas

| Origem (`src/lib`) | Destino |
|---|---|
| `admin-auth.ts` | `src/modules/admin/domain/admin-auth.ts` |
| `admin-validations.ts` | `src/modules/admin/presentation/schemas/admin.schema.ts` |
| `ai-pricing.ts` | `src/modules/assistant/domain/ai-pricing.ts` |
| `ai-usage-logger.ts` | `src/modules/assistant/infrastructure/ai-usage-logger.ts` |
| `analytics-utils.ts` | `src/modules/admin/application/analytics.ts` |
| `anthropic-env.ts` | `src/shared/config/ai/anthropic.ts` |
| `assistant-copilot.ts` | `src/modules/assistant/application/copilot-engine.ts` |
| `auth-cookies.ts` | `src/modules/authentication/infrastructure/auth-cookies.ts` |
| `auth-utils.ts` | `src/modules/authentication/application/auth-utils.ts` |
| `billing.ts` | `src/modules/billing/domain/billing.ts` |
| `booking-utils.ts` | `src/modules/booking/domain/booking-utils.ts` |
| `brazil-cities.ts` | `src/shared/locale/brazil/cities.ts` |
| `card-upgrade.server.ts` | `src/modules/billing/application/card-upgrade.application.ts` |
| `clinical-crypto.ts` | `src/modules/clinical/infrastructure/clinical-crypto.ts` |
| `clinical-documents-pdf.server.ts` | `src/modules/clinical/infrastructure/clinical-documents-pdf.server.ts` |
| `clinical-documents-pdf.ts` | `src/modules/clinical/infrastructure/clinical-documents-pdf.ts` |
| `clinical-documents-security.ts` | `src/modules/clinical/domain/document-security.ts` |
| `clinical-documents.ts` | `src/modules/clinical/domain/clinical-documents.ts` |
| `confirmation-status.ts` | `src/modules/appointments/domain/confirmation-status.ts` |
| `cookie-consent.ts` | `src/shared/privacy/cookie-consent.ts` |
| `copilot-insights.ts` | `src/modules/assistant/application/copilot-insights.ts` |
| `credential-tokens.ts` | `src/modules/authentication/infrastructure/credential-tokens.ts` |
| `crp-ai-check.ts` | `src/modules/directory/infrastructure/crp-ai-check.ts` |
| `crp-validation.ts` | `src/modules/directory/domain/crp-validation.ts` |
| `directory-utils.ts` | `src/modules/directory/domain/directory-utils.ts` |
| `friendly-errors.ts` | `src/shared/errors/friendly-errors.ts` |
| `gemini-env.ts` | `src/shared/config/ai/gemini.ts` |
| `google-calendar-sync.ts` | `src/modules/integrations/application/google-calendar-sync.application.ts` |
| `google-calendar.ts` | `src/modules/integrations/infrastructure/google-calendar.ts` |
| `google-sync-errors.ts` | `src/modules/integrations/domain/google-sync-errors.ts` |
| `legal.ts` | `src/shared/content/legal.ts` |
| `log-safe-error.ts` | `src/shared/observability/log-safe-error.ts` |
| `password.ts` | `src/modules/authentication/infrastructure/password.ts` |
| `payment-holds.ts` | `src/modules/booking/domain/payment-holds.ts` |
| `pix-billing.server.ts` | `src/modules/billing/application/pix-billing.application.ts` |
| `pix-brcode.ts` | `src/modules/billing/domain/pix-brcode.ts` |
| `plan-refunds.server.ts` | `src/modules/billing/application/plan-refunds.application.ts` |
| `prisma.ts` | `src/shared/database/prisma.ts` |
| `professional-access.server.ts` | `src/modules/authentication/application/professional-access.application.ts` |
| `professional-access.ts` | `src/modules/authentication/domain/professional-access.ts` |
| `pwa-offline.ts` | `src/modules/appointments/infrastructure/pwa-offline.ts` |
| `rate-limit.ts` | `src/shared/security/rate-limit.ts` |
| `regex.ts` | `src/shared/validation/regex.ts` |
| `reviews.ts` | `src/modules/reviews/domain/reviews.ts` |
| `route-access.ts` | `src/modules/authentication/presentation/route-access.ts` |
| `safe-compare.ts` | `src/shared/security/safe-compare.ts` |
| `session-policy.ts` | `src/modules/authentication/domain/session-policy.ts` |
| `stripe-connect-utils.ts` | `src/modules/billing/domain/stripe-connect-utils.ts` |
| `stripe-connect.server.ts` | `src/modules/billing/infrastructure/stripe-connect.server.ts` |
| `stripe-reconcile.ts` | `src/modules/billing/application/stripe-reconcile.application.ts` |
| `stripe.ts` | `src/modules/billing/infrastructure/stripe.ts` |
| `vitrine-commission.ts` | `src/modules/directory/domain/vitrine-commission.ts` |
| `voice-utils.ts` | `src/modules/assistant/presentation/voice-utils.ts` |
| `whatsapp-dispatcher.ts` | `src/modules/integrations/application/whatsapp-dispatcher.application.ts` |
| `whatsapp-errors.ts` | `src/modules/integrations/domain/whatsapp-errors.ts` |
| `whatsapp-video.ts` | `src/modules/integrations/domain/whatsapp-video.ts` |

## Pendências de separação estrita entre camadas

A migração de propriedade dos arquivos não conclui, por si só, a inversão de dependências. A inspeção estática encontrou serviços atualmente localizados em `application` que ainda importam `server-only` e Prisma diretamente (por exemplo, operações de billing, admin, appointments, clinical, booking e integrations). Eles foram preservados para não alterar comportamento sem uma refatoração específica de ports, adapters e composição. Em uma etapa seguinte, essas operações devem ser divididas em casos de uso puros e adapters/repositórios em `infrastructure`.

Também permanecem dependências de conveniência para arquivos mistos ainda em `lib` (como `assistant-utils.ts`, `clinic-utils.ts`, `date-utils.ts` e `masks-and-regex.ts`). Elas estão explicitadas como dívida de migração; não devem ser replicadas em `shared` nem em vários módulos.

Portanto, esta versão melhora a propriedade dos arquivos, distribui schemas e reduz imports legados, mas **não deve ser descrita como uma implementação integral de Clean Architecture nem como conclusão de toda a inversão de dependências**.
