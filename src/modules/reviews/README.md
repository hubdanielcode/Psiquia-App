# Module: `reviews`

Gerencia avaliações verificadas de pacientes (0–5 estrelas e comentário opcional) após o encerramento de uma consulta.

- **Application**: `application/reviews.application.ts`
- **Entry point**: `src/actions/reviews.ts` (autenticação, rate limit, Zod e `revalidatePath`)
- **Rules**: Paciente vinculado por `bookedByUserId` ou e-mail; proíbe autoavaliação; bloqueia avaliações antes do fim da sessão.
