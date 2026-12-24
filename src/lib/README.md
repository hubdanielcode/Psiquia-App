# `src/lib` — biblioteca interna

Esta pasta contém somente recursos técnicos genéricos, reutilizáveis e independentes dos domínios da aplicação.

## Utilitários

- `utils/`: operações puras sobre strings, números, arrays e objetos, além de `cn()` para composição de classes CSS.
- `validations/primitives/`: predicados genéricos para validar tipos e estruturas básicas. O ponto público de exportação é `validations/index.ts`; a pasta `primitives` não possui `index.ts`.
- `qr-code.ts`: implementação técnica genérica para geração de QR Codes.

## O que não pertence a `lib`

Regras de negócio, políticas, integrações externas, acesso ao banco, configuração da aplicação, autenticação, pagamentos, documentos clínicos e funcionalidades de domínios devem permanecer nos respectivos módulos ou em `shared/`, quando forem capacidades transversais da aplicação.

Schemas de entrada e validações específicas pertencem a `modules/<context>/presentation/schemas`; invariantes e regras de negócio pertencem ao domínio proprietário.
