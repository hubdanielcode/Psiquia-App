# Módulo `reviews`

Gerencia avaliações verificadas de pacientes (0 a 5 estrelas e comentário opcional) após o encerramento de uma consulta.

- **Aplicação:** `application/reviews.application.ts`.

- **Ponto de entrada:** `src/actions/reviews.ts` (autenticação, rate limit, Zod e `revalidatePath`).

- **Regras:** o paciente deve estar vinculado por `bookedByUserId` ou e-mail; autoavaliações são proibidas; avaliações anteriores ao fim da sessão são bloqueadas.
