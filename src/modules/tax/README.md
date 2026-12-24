# Módulo `tax`

Gerencia os dados da página `/fiscal`: elegibilidade Pro/Admin, perfil fiscal do profissional e lista de sessões pagas com número de recibo canônico.

- **Aplicação:** `application/tax.application.ts`.

- **Dependências compartilhadas:** `@/shared/billing/pro-gate.server`, `@/shared/billing/receipt-utils` e `@/shared/contracts/booking.dto`.

- **Ponto de entrada:** `src/actions/tax.ts` (adaptador fino com `"use server"`).

- **Regra sensível:** somente sessões pagas pertencentes ao `userId` autenticado podem ser consideradas.
