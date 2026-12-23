# Rules — Security (Psiquia)

1. Derive `userId` sempre da sessão autenticada no servidor (`auth()` / helpers de `src/shared/auth`). Nunca confie em `userId` enviado pelo cliente.
2. Envolva todas as queries de leitura e escrita de recursos do usuário com `where: { id, userId }` (ou filtro equivalente de propriedade).
3. Use `select` explícito em consultas que alimentam DTOs enviados ao cliente. Nunca exponha `passwordHash`, tokens OAuth, chaves ou bytes brutos de documentos sem checagem.
4. Preserve criptografia AES-256-GCM e AAD (`userId:patientId`) em `ClinicalNote` e `google-calendar-oauth:<userId>:*` em tokens OAuth.
5. Toda nova tabela em `prisma/schema.prisma` precisa entrar em `prisma/rls-lockdown.sql` com `ENABLE ROW LEVEL SECURITY` e `REVOKE ALL`.
6. Nunca leia, imprima ou versione arquivos `.env*` com valores reais (apenas `.env.example`).
7. Em erros capturados, use `logSafeError` e `getFriendlyErrorMessage` (`@/shared/errors`) para nunca vazar stack traces ou payloads de provedores.
