# Módulo `clinical`

Gerencia o Prontuário Simplificado (evoluções criptografadas com AES-256-GCM), documentos psicológicos conforme CFP nº 06/2019 e verificação pública de hash.

- **Aplicação:**
  - `application/clinical-notes.application.ts` — operações CRUD de evoluções clínicas com AAD `userId:patientId` e descriptografia isolada por registro.
  - `application/clinical-document-helpers.server.ts` — DTOs, `documentAad`, `decryptDocumentPayload` e `resolveProfessionalDisplay`.
  - `application/clinical-documents.application.ts` — listagem, emissão, regeneração de links, envio por e-mail, WhatsApp Cloud e `wa.me`, além de revogação.
  - `application/document-verification.application.ts` — consulta pública de autenticidade (`DOC-XXXXXXXX`, sem dados pessoais identificáveis) e validação de integridade SHA-256.

- **Pontos de entrada:** `src/actions/clinical-notes.ts`, `src/actions/clinical-documents.ts` e `src/actions/document-verification.ts` (adaptadores finos com `"use server"`).

- **Segurança:** AAD vinculado a `userId:patientId` / `clinical-doc:<userId>:<patientId>`; o token é persistido antes do envio externo; conteúdo clínico não deve aparecer nos logs.
