# Como o Código do Psiquia Funciona (Guia Rápido para Devs)

Este guia explica a organização do projeto em linguagem simples — ideal para entender, dar manutenção e explicar em revisões ou entrevistas.

---

## 1. A Regra de Ouro: 4 Camadas Bem Separadas

Pense no sistema como um restaurante. Cada camada tem uma função e não faz o serviço das outras.

### 1. Salão: a tela

Onde fica: `src/components/` e `src/app/**/page.tsx`

- Exibe botões, formulários e tabelas em PT-BR.
- Não acessa o `prisma` nem guarda segredos.
- Para salvar algo, chama uma Server Action.

### 2. Metre: a porta de entrada

Onde fica: `src/actions/*.ts` e `src/app/api/*/route.ts`

- Confere o login (`session.user.id`).
- Valida os dados com Zod, barrando lixo e acesso a dados de outro usuário.
- Aplica rate limit quando necessário.
- Entrega o pedido ao módulo certo e devolve `{ success, message, data }`.
- Uma action nunca importa outra action.

### 3. Cozinha: as regras de negócio

Onde fica: `src/modules/<dominio>/`

- Há uma pasta por assunto: `appointments`, `patients`, `billing`, `clinical`, `admin`, `authentication`, `booking`, `directory`, `integrations`, `assistant`, `reviews`, `schedule` e `tax`.
- `domain/` (por enquanto, só em `patients`): guarda as regras puras, sem banco nem rede, fáceis de testar.
- `application/` guarda os casos de uso com `prisma` e integrações (Stripe, Gemini, Google Calendar, WhatsApp).
- O `README.md` de cada módulo diz o que pertence a ele.

### 4. Despensa: o compartilhado

Onde fica: `src/shared/`

- `contracts/`: tipos comuns, como `ActionResult` e `AppointmentDTO`.
- `auth/`: sessão e verificação de admin ou profissional.
- `database/`: cliente `prisma`.
- `errors/`: mensagens de erro amigáveis.
- `config/`: URL base do app (`getAppBaseUrl`).
