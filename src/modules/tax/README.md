# Module: `tax`

Gerencia dados da página `/fiscal`: elegibilidade Pro/Admin, perfil fiscal do profissional e lista de sessões pagas com número de recibo canônico.

- **Application**: `application/tax.application.ts`
- **Shared dependencies**: `@/shared/billing/pro-gate.server`, `@/shared/billing/receipt-utils`, `@/shared/contracts/booking.dto`
- **Entry point**: `src/actions/tax.ts` (adaptador fino `"use server"`)
- **Sensitive rules**: Apenas sessões pagas pertencentes ao `userId` autenticado.
