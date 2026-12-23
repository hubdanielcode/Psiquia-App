# System Overview — Psiquia

O **Psiquia** é uma plataforma SaaS para psicólogos e profissionais de saúde mental no Brasil, construída com:

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript 5
- **UI**: Tailwind CSS v4 + shadcn/ui (Radix)
- **Banco de Dados**: PostgreSQL (Supabase como banco apenas, nunca Supabase Auth) + Prisma 7 (`@prisma/adapter-pg`)
- **Autenticação**: Auth.js v5 (`next-auth` beta), sessões JWT, Google OAuth + credenciais com bcrypt
- **Pagamentos**: Stripe (assinaturas Pro/Ultra, Pix, Stripe Connect Express e reembolsos)
- **IA**: Google Gemini (`@google/genai`) para Copiloto clínico/administrativo e pré-verificação de documentos
- **Integrações**: Google Calendar/Meet, Meta WhatsApp Cloud API v22, Resend (e-mails transacionais)

## Fluxo Padrão de Dados

```text
Página / Componente (src/app, src/components)
  └─> Server Action / Route Handler (adaptador fino: sessão, rate limit, Zod, revalidatePath)
        └─> Application Use Case (src/modules/<dominio>/application/)
              ├─> Domain Rules (funções e políticas em modules/*/domain)
              └─> Infrastructure (Prisma, Stripe, Google, WhatsApp, Gemini, Email)
```

Para leituras iniciais em **Server Components**, páginas podem chamar diretamente os casos de uso de leitura de `src/modules/<dominio>/application/` sem passar por Server Action.

## Diretórios Principais

- `src/app/` — App Router (rotas públicas, painel, admin, API routes e webhooks).
- `src/modules/` — Domínios de negócio (cada módulo contém um `README.md` curto e apenas as camadas necessárias).
- `src/shared/` — Código transversal compartilhado por 2 ou mais módulos (`contracts`, `config`, `auth`, `database`, `errors`, `schedule`, `billing`).
- `src/actions/` — Entry points `"use server"` do Next.js (mantidos como adaptadores finos e estáveis para os consumidores existentes).
- `src/lib/` — Biblioteca técnica genérica (utils, validações primitivas e QR Code); testes legados permanecem em `tests/`.
