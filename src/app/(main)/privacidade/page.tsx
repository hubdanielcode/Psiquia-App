import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocumentShell, LegalSection, type LegalTocItem } from "@/components/legal/legal-document-shell";
import { CookieSettingsButton } from "@/components/legal/cookie-consent-provider";
import { LEGAL_COOKIES, LEGAL_OPERATOR, LEGAL_SUBPROCESSORS } from "@/shared/content/legal";

export const metadata: Metadata = {
  title: "Política de Privacidade e Cookies — Psiquia",
  description:
    "Saiba como o Psiquia coleta, usa e protege seus dados pessoais conforme a LGPD, nossa lista de subprocessadores e nosso aviso de cookies.",
};

const TOC: readonly LegalTocItem[] = [
  { id: "visao-geral", label: "Visão Geral e Papéis na LGPD" },
  { id: "dados-coletados", label: "Dados Pessoais Coletados" },
  { id: "finalidades-bases", label: "Finalidades e Bases Legais (LGPD)" },
  { id: "subprocessadores", label: "Subprocessadores e Parceiros" },
  { id: "transferencia-retencao", label: "Transferência Internacional e Retenção" },
  { id: "seguranca", label: "Segurança da Informação" },
  { id: "direitos-lgpd", label: "Seus Direitos como Titular (Art. 18)" },
  { id: "cookies", label: "Aviso de Cookies" },
  { id: "contato-dpo", label: "Contato e Encarregado (DPO)" },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalDocumentShell
      currentPath="/privacidade"
      badgeLabel="Privacidade & LGPD"
      title="Política de Privacidade e Aviso de Cookies"
      subtitle="Explicamos de forma clara e transparente quais dados tratamos no Psiquia, com quais subprocessadores compartilhamos informações para operar a plataforma, seus direitos sob a LGPD e como utilizamos cookies."
      toc={TOC}
    >
      <LegalSection
        id="visao-geral"
        number="01"
        title="Visão Geral e Papéis sob a LGPD"
      >
        <p>
          O <strong>{LEGAL_OPERATOR.brandName}</strong>, operado por <strong>{LEGAL_OPERATOR.companyName}</strong>, leva a proteção de dados pessoais
          a sério e atua em conformidade com a Lei Geral de Proteção de Dados Pessoais (<strong>LGPD — Lei nº 13.709/2018</strong>) e o Marco Civil da
          Internet (Lei nº 12.965/2014).
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Dados da sua conta de usuário (Controlador):</strong> para os dados de cadastro, login e assinatura do profissional que utiliza o
            Psiquia, atuamos como <strong>Controlador</strong>.
          </li>
          <li>
            <strong>Dados dos seus pacientes inseridos na agenda (Operador):</strong> para os dados de pacientes que você cadastra em seus
            agendamentos, <strong>você (profissional ou clínica) é o Controlador</strong> e o Psiquia atua exclusivamente como{" "}
            <strong>Operador</strong>, regido pelo nosso{" "}
            <Link
              href="/dpa"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              Acordo de Processamento de Dados (DPA)
            </Link>
            .
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="dados-coletados"
        number="02"
        title="Dados Pessoais que Coletamos"
      >
        <p>Coletamos apenas os dados necessários para entregar o serviço:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Dados de cadastro e autenticação:</strong> nome, endereço de e-mail, senha armazenada exclusivamente em formato criptografado
            (hash <code>bcrypt</code>) ou identificadores básicos de perfil caso você opte por entrar com o <strong>Google</strong> (nome, e-mail e
            foto de perfil).
          </li>
          <li>
            <strong>Documentos de verificação profissional (psicólogos):</strong> número do CRP, CPF, foto ou PDF da Carteira de Identidade
            Profissional (CRP) e documento de identidade (RG ou CNH), utilizados exclusivamente para validar a habilitação profissional, prevenir
            fraudes e apoiar a conferência manual no Cadastro Nacional do CFP.
          </li>
          <li>
            <strong>Dados de assinatura, pagamentos e reembolsos:</strong> plano ativo (Gratuito, Psiquia Pro ou Psiquia Ultra), periodicidade
            (mensal ou anual), forma de pagamento (cartão recorrente ou Pix avulso), data de vencimento/renovação, identificadores técnicos gerados
            pelo <strong>Stripe</strong> e histórico de pedidos de reembolso ou disputas (incluindo número e região do CRP e o item contratado). Não
            temos acesso nem armazenamos o número completo do seu cartão de crédito ou CVV.
          </li>
          <li>
            <strong>Dados inseridos por você na agenda:</strong> nome do paciente, data e horário da sessão, telefone/WhatsApp (opcional), valor da
            sessão em reais (opcional), status de pagamento (pago/pendente) e observações livres (opcional).
          </li>
          <li>
            <strong>Registros técnicos mínimos:</strong> logs técnicos de requisição, endereço IP e informações básicas do navegador gerados pelo
            servidor de hospedagem para proteção contra abusos, diagnóstico de falhas e cumprimento do Marco Civil da Internet.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="finalidades-bases"
        number="03"
        title="Finalidades e Bases Legais (LGPD)"
      >
        <p>Tratamos seus dados pessoais somente mediante bases legais previstas no Art. 7º da LGPD:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Execução de contrato (Art. 7º, V):</strong> criar e autenticar sua conta, exibir e salvar sua agenda semanal, operar o Assistente
            Virtual (no plano Psiquia Pro) e processar assinaturas/cancelamentos.
          </li>
          <li>
            <strong>Cumprimento de obrigação legal ou regulatória (Art. 7º, II):</strong> atendimento a exigências fiscais, contábeis, do Código de
            Defesa do Consumidor e guarda de registros de acesso prevista no Marco Civil da Internet.
          </li>
          <li>
            <strong>Legítimo interesse (Art. 7º, IX):</strong> prevenção a fraudes, proteção da segurança da infraestrutura e correção de erros
            técnicos, sempre respeitando suas expectativas e direitos.
          </li>
          <li>
            <strong>Consentimento (Art. 7º, I):</strong> quando você opta por vincular sua conta Google ou ativa recursos opcionais que dependam de
            autorização explícita.
          </li>
        </ul>
        <p>
          <strong>Não vendemos dados pessoais</strong> nem exibimos anúncios de terceiros baseados em dados da sua agenda ou dos seus pacientes.
        </p>
      </LegalSection>

      <LegalSection
        id="subprocessadores"
        number="04"
        title="Subprocessadores e Provedores de Infraestrutura"
      >
        <p>Para oferecer o Psiquia com segurança, escalabilidade e alta disponibilidade, contamos com os seguintes subprocessadores essenciais:</p>

        <div className="overflow-x-auto rounded-xl border border-[#E5E5E5]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E5] bg-[#E5E5E5]/30 text-[#282828]">
              <tr>
                <th className="px-4 py-3 font-extrabold">Subprocessador</th>
                <th className="px-4 py-3 font-extrabold">Finalidade</th>
                <th className="px-4 py-3 font-extrabold">Dados tratados</th>
                <th className="px-4 py-3 font-extrabold">Localização</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              {LEGAL_SUBPROCESSORS.map((sub) => (
                <tr
                  key={sub.name}
                  className="align-top"
                >
                  <td className="px-4 py-3 font-bold text-[#282828]">
                    <div>{sub.name}</div>
                    <a
                      href={sub.privacyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-[11px] font-semibold text-[#005EFF] hover:underline"
                    >
                      Política de Privacidade ↗
                    </a>
                  </td>
                  <td className="px-4 py-3 text-[#282828]/85">{sub.role}</td>
                  <td className="px-4 py-3 text-[#282828]/75">{sub.dataProcessed}</td>
                  <td className="px-4 py-3 text-[#282828]/75">{sub.location}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-[#282828]/65">
          Nota sobre <strong>Google Gemini API</strong> e <strong>Anthropic Claude API</strong>: no Copiloto IA, somente o contexto estritamente
          necessário da agenda é enviado ao Google Gemini no momento do comando. Na verificação cadastral de psicólogos, os anexos do CRP e RG/CNH
          são revisados manualmente pela administração e conferidos no Cadastro Nacional do CFP; quando habilitadas, podem passar por pré-análise
          automatizada por IA (<strong>IA 1 — Google Gemini</strong> para formato/dados/nomes e <strong>IA 2 — Anthropic Claude</strong> para detecção
          de sinais de alteração), sempre com decisão final humana. Dados de pacientes nunca são enviados à Anthropic; prazos de retenção e regras de
          uso de dados da API seguem os Termos Comerciais e a Política de Privacidade vigentes de cada provedor.
        </p>
      </LegalSection>

      <LegalSection
        id="transferencia-retencao"
        number="05"
        title="Transferência Internacional e Retenção de Dados"
      >
        <p>
          Como nossos subprocessadores (Supabase, Stripe, Google e provedor de hospedagem em nuvem) operam infraestrutura global, parte dos dados pode
          ser armazenada ou processada fora do Brasil (em especial nos Estados Unidos). Essas transferências seguem o Art. 33 da LGPD, apoiadas em
          cláusulas contratuais padrão de proteção de dados e controles rigorosos de segurança.
        </p>
        <p>
          <strong>Retenção e exclusão:</strong> mantemos seus dados enquanto sua conta permanecer ativa. Caso você exclua um agendamento, ele é
          removido do banco de dados principal imediatamente. Você pode excluir sua conta diretamente em <strong>Meu Perfil</strong> (`/perfil`),
          observada a verificação de pendências financeiras (incluindo o prazo de 80 dias após o último Pix de consulta na Vitrine). Ao excluir a
          conta, apagamos seus dados pessoais e tokens de acesso na hora — ressalvadas as informações preservadas por obrigação legal, fiscal,
          prevenção a fraudes ou defesa em processos: <strong>identificadores de transação da Stripe (`PixPlanPayment` e `PlanRefundRecord`)
          permanecem mantidos de forma desvinculada da conta excluída</strong>, além de logs de acesso do Marco Civil da Internet (6 meses), com
          fundamento nos incisos II e IX do Art. 7º da LGPD. Para psicólogos, a guarda legal dos prontuários e documentos clínicos após a exportação
          e exclusão da conta é de sua exclusiva responsabilidade.
        </p>
      </LegalSection>

      <LegalSection
        id="seguranca"
        number="06"
        title="Medidas de Segurança da Informação"
      >
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Criptografia em trânsito (HTTPS/TLS):</strong> toda comunicação entre seu navegador, a aplicação e o banco de dados é
            criptografada.
          </li>
          <li>
            <strong>Senhas protegidas:</strong> senhas cadastradas com e-mail são armazenadas com hash unidirecional <code>bcrypt</code> (custo 12) e
            tokens de redefinição são armazenados em SHA-256 com expiração de 1 hora.
          </li>
          <li>
            <strong>Isolamento e Row-Level Security (RLS):</strong> todas as tabelas no PostgreSQL (Supabase) possuem RLS habilitado e acesso direto
            público (<code>anon</code> / <code>authenticated</code>) revogado; todas as operações no servidor verificam a propriedade do registro por{" "}
            <code>userId</code>.
          </li>
          <li>
            <strong>Sessões seguras:</strong> cookies de sessão JWT com proteção HttpOnly e proteção anti-CSRF nativa.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="direitos-lgpd"
        number="07"
        title="Seus Direitos como Titular (Art. 18 da LGPD)"
      >
        <p>Você pode solicitar a qualquer momento:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Confirmação da existência de tratamento e acesso aos seus dados;</li>
          <li>Correção de dados incompletos, inexatos ou desatualizados;</li>
          <li>Anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade com a LGPD;</li>
          <li>Portabilidade dos dados a outro fornecedor, mediante requisição expressa;</li>
          <li>Eliminação dos dados tratados com base no consentimento e revogação desse consentimento;</li>
          <li>Informação sobre as entidades públicas e privadas com as quais realizamos uso compartilhado de dados.</li>
        </ul>
        <p>
          Para exercer qualquer direito, envie um e-mail para{" "}
          <a
            href={`mailto:${LEGAL_OPERATOR.privacyEmail}`}
            className="font-semibold text-[#005EFF] hover:underline"
          >
            {LEGAL_OPERATOR.privacyEmail}
          </a>
          . Responderemos em até <strong>15 (quinze) dias</strong>, conforme a LGPD. Você também pode peticionar à Autoridade Nacional de Proteção de
          Dados (ANPD).
        </p>
      </LegalSection>

      {/* Dedicated Cookie Notice section as requested */}
      <LegalSection
        id="cookies"
        number="08"
        title="Aviso de Cookies"
      >
        <p>
          Cookies são pequenos arquivos de texto armazenados pelo navegador para garantir o funcionamento seguro da aplicação. O Psiquia adota uma
          política minimalista: utilizamos <strong>apenas cookies estritamente necessários</strong> para autenticação, segurança e processamento de
          pagamento.
        </p>
        <p>
          <strong>Não utilizamos cookies de publicidade, pixels de redes sociais ou rastreadores comportamentais de terceiros.</strong>
        </p>

        <div className="overflow-x-auto rounded-xl border border-[#E5E5E5]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E5] bg-[#E5E5E5]/30 text-[#282828]">
              <tr>
                <th className="px-4 py-3 font-extrabold">Cookie</th>
                <th className="px-4 py-3 font-extrabold">Provedor</th>
                <th className="px-4 py-3 font-extrabold">Categoria</th>
                <th className="px-4 py-3 font-extrabold">Finalidade e duração</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              {LEGAL_COOKIES.map((cookie) => (
                <tr
                  key={cookie.name}
                  className="align-top"
                >
                  <td className="px-4 py-3 font-mono text-[11px] font-semibold text-[#005EFF]">{cookie.name}</td>
                  <td className="px-4 py-3 font-semibold text-[#282828]">{cookie.provider}</td>
                  <td className="px-4 py-3 text-[#282828]/80">{cookie.category}</td>
                  <td className="px-4 py-3 text-[#282828]/75">
                    <p>{cookie.purpose}</p>
                    <p className="mt-1 text-[11px] font-medium text-[#282828]/55">Retenção: {cookie.duration}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p>
          <strong>Como gerenciar cookies:</strong> você pode bloquear ou apagar cookies a qualquer momento nas configurações do seu navegador (Chrome,
          Edge, Firefox ou Safari). Note, porém, que desativar os cookies estritamente necessários impedirá que você permaneça conectado à sua agenda
          ou conclua o checkout no Stripe.
        </p>

        <div className="pt-1">
          <CookieSettingsButton
            variant="button"
            label="Abrir configurações de cookies"
          />
        </div>
      </LegalSection>

      <LegalSection
        id="contato-dpo"
        number="09"
        title="Contato e Encarregado pelo Tratamento de Dados (DPO)"
      >
        <p>
          Para dúvidas sobre esta Política, sobre o Aviso de Cookies ou sobre solicitações da LGPD, entre em contato com o nosso Encarregado pelo
          Tratamento de Dados Pessoais:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Responsável:</strong> {LEGAL_OPERATOR.dpoName}
          </li>
          <li>
            <strong>E-mail de Privacidade:</strong>{" "}
            <a
              href={`mailto:${LEGAL_OPERATOR.privacyEmail}`}
              className="font-semibold text-[#005EFF] hover:underline"
            >
              {LEGAL_OPERATOR.privacyEmail}
            </a>
          </li>
        </ul>
      </LegalSection>
    </LegalDocumentShell>
  );
}
