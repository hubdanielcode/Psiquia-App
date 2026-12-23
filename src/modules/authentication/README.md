# Module: `authentication`

Gerencia login por credenciais e OAuth Google, cadastro de pacientes e psicólogos (com pré-análise dupla de CRP/RG), verificação de e-mail e recuperação de senha com revogação de sessões (`sessionVersion`).

- **Application**:
  - `application/auth-signin.application.ts` — pré-checagem de credenciais/verificação de e-mail e leitura segura de cookies de sessão.
  - `application/auth-signup.application.ts` — criação de conta, emissão de token de verificação de e-mail, reenvio e confirmação de e-mail, além da pré-análise IA dupla para psicólogos.
  - `application/auth-password-reset.application.ts` — solicitação e consumo atômico de token de redefinição de senha.
- **Entry points**: `src/actions/auth.ts` (adaptador fino `"use server"` com Zod, rate limit distribuído, cookies/headers e `signIn`/`signOut` do Auth.js).
- **Nota**: `ActionResult` vive em `src/shared/contracts/action-result.ts`.
