export interface LegalNavItem {
  href: string;
  label: string;
  shortLabel: string;
  description: string;
}

export interface SubprocessorItem {
  name: string;
  role: string;
  dataProcessed: string;
  location: string;
  privacyUrl: string;
}

export interface CookieItem {
  name: string;
  provider: string;
  category: "Estritamente necessário" | "Pagamento e segurança";
  purpose: string;
  duration: string;
}

export const LEGAL_LAST_UPDATED = "25 de Dezembro de 2026";
export const LEGAL_VERSION = "1.0";
export const CDC_WITHDRAWAL_DAYS = 7;

/**
 * Operator identification used across all legal pages.
 * Supports natural person (CPF + full name) by default, or legal entity when NEXT_PUBLIC_LEGAL_CNPJ is set.
 * Customize via NEXT_PUBLIC_LEGAL_* env vars before production launch.
 */
const OFFICIAL_SUPPORT_EMAIL = "suporte@agendapsiquia.com.br";

function resolveOfficialSupportEmail(raw: string | undefined): string {
  const trimmed = raw?.trim() || "";
  if (!trimmed || trimmed.toLowerCase().endsWith("@psiquia.app")) {
    return OFFICIAL_SUPPORT_EMAIL;
  }
  return trimmed;
}

export const LEGAL_OPERATOR = {
  brandName: "Psiquia",
  companyName: process.env.NEXT_PUBLIC_LEGAL_COMPANY_NAME?.trim() || "[Nome completo do responsável a preencher]",
  cnpj: process.env.NEXT_PUBLIC_LEGAL_CNPJ?.trim() || "",
  cpf: process.env.NEXT_PUBLIC_LEGAL_CPF?.trim() || "[CPF a preencher]",
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS?.trim() || "[Cidade/UF — Brasil]",
  supportEmail: resolveOfficialSupportEmail(process.env.NEXT_PUBLIC_LEGAL_SUPPORT_EMAIL),
  privacyEmail: resolveOfficialSupportEmail(process.env.NEXT_PUBLIC_LEGAL_PRIVACY_EMAIL),
  dpoName: process.env.NEXT_PUBLIC_LEGAL_DPO_NAME?.trim() || "Encarregado de Proteção de Dados (DPO) — Psiquia",
  hostProvider: process.env.NEXT_PUBLIC_LEGAL_HOST_PROVIDER?.trim() || "Vercel Inc. (ou provedor de hospedagem em nuvem configurado)",
  jurisdictionCity: process.env.NEXT_PUBLIC_LEGAL_JURISDICTION?.trim() || "São Paulo/SP",
} as const;

export interface LegalOperatorIdentity {
  name: string;
  documentLabel: "CNPJ" | "CPF";
  documentValue: string;
  locationLabel: "Sede" | "Localidade";
  address: string;
}

export function getLegalOperatorIdentity(operator: {
  companyName: string;
  cnpj: string;
  cpf: string;
  address: string;
} = LEGAL_OPERATOR): LegalOperatorIdentity {
  const cnpj = operator.cnpj.trim();
  if (cnpj.length > 0) {
    return {
      name: operator.companyName,
      documentLabel: "CNPJ",
      documentValue: cnpj,
      locationLabel: "Sede",
      address: operator.address,
    };
  }

  return {
    name: operator.companyName,
    documentLabel: "CPF",
    documentValue: operator.cpf.trim() || "[CPF a preencher]",
    locationLabel: "Localidade",
    address: operator.address,
  };
}

export const LEGAL_NAV_ITEMS: readonly LegalNavItem[] = [
  {
    href: "/termos",
    label: "Termos de Uso",
    shortLabel: "Termos de Uso",
    description: "Regras de uso, planos, pagamentos por cartão ou Pix e cancelamento.",
  },
  {
    href: "/privacidade",
    label: "Privacidade e Cookies",
    shortLabel: "Privacidade",
    description: "Como tratamos dados, subprocessadores e aviso de cookies.",
  },
  {
    href: "/dpa",
    label: "Acordo de Processamento (DPA)",
    shortLabel: "DPA (LGPD)",
    description: "Regras de tratamento de dados dos seus pacientes sob a LGPD.",
  },
  {
    href: "/reembolso",
    label: "Reembolso e Cancelamento",
    shortLabel: "Reembolso (CDC)",
    description: "Direito de arrependimento de 7 dias (CDC), estorno e gestão de planos.",
  },
  {
    href: "/faq",
    label: "Perguntas Frequentes",
    shortLabel: "FAQ",
    description: "Dúvidas comuns de psicólogos e pacientes sobre o funcionamento do Psiquia.",
  },
] as const;

export const LEGAL_SUBPROCESSORS: readonly SubprocessorItem[] = [
  {
    name: "Supabase Inc.",
    role: "Banco de dados PostgreSQL gerenciado",
    dataProcessed:
      "Dados cadastrais da conta, agendamentos, observações, valores e status de assinatura (com criptografia em trânsito e Row-Level Security ativado).",
    location: "Estados Unidos / infraestrutura em nuvem AWS",
    privacyUrl: "https://supabase.com/privacy",
  },
  {
    name: "Stripe, Inc. / Stripe Brasil Soluções de Pagamento Ltda.",
    role: "Processamento de pagamentos (cartão e Pix), assinaturas recorrentes e Portal do Cliente",
    dataProcessed:
      "Nome, e-mail, identificadores de cliente/assinatura/pagamento, faturas e dados de cobrança inseridos diretamente no checkout seguro do Stripe.",
    location: "Brasil e Estados Unidos",
    privacyUrl: "https://stripe.com/br/privacy",
  },
  {
    name: "Google LLC (Google OAuth e Google Gemini API)",
    role: "Autenticação social opcional ('Continuar com Google'), Copiloto IA do Psiquia Ultra e, quando habilitada, IA 1 na pré-análise cadastral de documentos de psicólogos (CRP e RG/CNH)",
    dataProcessed:
      "Na autenticação OAuth: nome, e-mail e foto de perfil. No Assistente Virtual: comandos e contexto estritamente necessário da agenda. Na verificação profissional (quando a IA 1 estiver habilitada): imagem/PDF da Carteira do CRP e RG/CNH, código do CRP e nome cadastrado, exclusivamente para conferir formato, validade e consistência de dados antes da revisão humana.",
    location: "Estados Unidos / rede global Google Cloud",
    privacyUrl: "https://policies.google.com/privacy",
  },
  {
    name: "Anthropic, PBC (Claude API)",
    role: "IA 2 (quando habilitada) na verificação cadastral de documentos de psicólogos (detecção visual de sinais de alteração ou falsificação em CRP e RG/CNH)",
    dataProcessed:
      "Apenas no cadastro/reenvio de psicólogos quando a IA 2 estiver habilitada (nunca dados de pacientes): imagem/PDF da Carteira do CRP e do documento de identidade (RG/CNH) para análise visual de integridade, sujeito aos Termos Comerciais e Política de Privacidade da API da Anthropic.",
    location: "Estados Unidos",
    privacyUrl: "https://www.anthropic.com/legal/privacy",
  },
  {
    name: LEGAL_OPERATOR.hostProvider,
    role: "Hospedagem da aplicação web, rede de entrega (CDN) e proteção contra abusos",
    dataProcessed:
      "Requisições HTTP/HTTPS, endereço IP, cabeçalhos técnicos do navegador e logs operacionais temporários para estabilidade e segurança.",
    location: "Infraestrutura global em nuvem (Estados Unidos / Brasil)",
    privacyUrl: "https://vercel.com/legal/privacy-policy",
  },
] as const;

export const LEGAL_COOKIES: readonly CookieItem[] = [
  {
    name: "authjs.session-token / __Secure-authjs.session-token",
    provider: "Psiquia (Auth.js)",
    category: "Estritamente necessário",
    purpose: "Mantém sua sessão autenticada com segurança via token JWT criptografado (HttpOnly).",
    duration: "Sessão / até 30 dias ou logout",
  },
  {
    name: "authjs.csrf-token / __Host-authjs.csrf-token",
    provider: "Psiquia (Auth.js)",
    category: "Estritamente necessário",
    purpose: "Protege formulários de login, cadastro e saída contra ataques CSRF (Cross-Site Request Forgery).",
    duration: "Sessão",
  },
  {
    name: "authjs.callback-url / authjs.pkce.code_verifier",
    provider: "Psiquia (Auth.js)",
    category: "Estritamente necessário",
    purpose: "Preserva a rota de destino e valida o retorno seguro durante a autenticação com Google OAuth.",
    duration: "Temporário (minutos)",
  },
  {
    name: "__stripe_mid / __stripe_sid",
    provider: "Stripe",
    category: "Pagamento e segurança",
    purpose:
      "Utilizados exclusivamente nas páginas hospedadas do Stripe (Checkout e Portal do Cliente) para prevenção a fraudes e processamento do pagamento.",
    duration: "30 minutos a 1 ano (gerenciado pelo Stripe)",
  },
] as const;
