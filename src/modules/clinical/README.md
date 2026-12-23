# Module: `clinical`

Gerencia Prontuário Simplificado (evoluções criptografadas AES-256-GCM), documentos psicológicos CFP nº 06/2019 e verificação pública de hash.

- **Application**:
  - `application/clinical-notes.application.ts` — CRUD de evoluções clínicas com AAD `userId:patientId` e descriptografia isolada por linha.
  - `application/clinical-document-helpers.server.ts` — DTOs, `documentAad`, `decryptDocumentPayload` e `resolveProfessionalDisplay`.
  - `application/clinical-documents.application.ts` — listagem, emissão, regeneração de link, envio (e-mail, WhatsApp Cloud e `wa.me`) e revogação.
  - `application/document-verification.application.ts` — consulta pública de autenticidade (`DOC-XXXXXXXX`, sem PII) e validação de integridade SHA-256.
- **Entry points**: `src/actions/clinical-notes.ts`, `src/actions/clinical-documents.ts` e `src/actions/document-verification.ts` (adaptadores finos `"use server"`).
- **Security**: AAD vinculado a `userId:patientId` / `clinical-doc:<userId>:<patientId>`, persistência de token antes do envio externo e zero vazamento de conteúdo clínico em logs.
