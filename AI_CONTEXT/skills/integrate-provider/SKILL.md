# Skill: Integrate Provider

1. Isole o cliente e payloads do provedor em `src/modules/integrations/<provedor>/` (ou módulo legado enquanto não migrado).
2. Leia credenciais exclusivamente server-side, falhando fechado quando ausentes.
3. Adicione timeouts, tratamento de erro seguro (`logSafeError`) e verificação de assinatura para webhooks.
4. Não coloque helpers genéricos (ex.: `getAppBaseUrl`) dentro de um módulo de provedor.
