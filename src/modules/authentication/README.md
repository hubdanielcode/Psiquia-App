# Módulo `authentication`

Gerencia login por credenciais e OAuth do Google, cadastro de pacientes e psicólogos (com pré-análise dupla de CRP/RG), verificação de e-mail e recuperação de senha com revogação de sessões por `sessionVersion`.

- **Aplicação:**
  - `application/auth-signin.application.ts` — pré-verificação de credenciais e confirmação de e-mail, além da leitura segura de cookies de sessão.
  - `application/auth-signup.application.ts` — criação de conta, emissão, reenvio e confirmação de tokens de verificação de e-mail, além da pré-análise dupla por IA para psicólogos.
  - `application/auth-password-reset.application.ts` — solicitação e consumo atômico de tokens de redefinição de senha.

- **Ponto de entrada:** `src/actions/auth.ts` (adaptador fino com `"use server"`, Zod, rate limit distribuído, cookies/headers e `signIn`/`signOut` do Auth.js).

- **Observação:** `ActionResult` está definido em `src/shared/contracts/action-result.ts`.
