import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import {
  LegalDocumentShell,
  LegalSection,
  type LegalTocItem,
} from "@/components/legal/legal-document-shell";
import { BILLING_PLANS, FREE_APPOINTMENT_LIMIT } from "@/lib/billing";
import { CDC_WITHDRAWAL_DAYS, LEGAL_OPERATOR } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Política de Reembolso e Cancelamento — Marcaí",
  description:
    "Regras de cancelamento da assinatura Marcaí Pro e garantia do direito de arrependimento em 7 dias conforme o Código de Defesa do Consumidor (CDC).",
};

const TOC: readonly LegalTocItem[] = [
  { id: "cdc-7-dias", label: "Direito de Arrependimento em 7 Dias (CDC)" },
  { id: "como-solicitar", label: "Como Solicitar o Reembolso e Prazos" },
  { id: "cancelamento-continuo", label: "Cancelamento Após 7 Dias (Sem Multa)" },
  { id: "renovacoes-duplicidade", label: "Renovações e Cobranças Indevidas" },
  { id: "dados-apos-cancelar", label: "O que Acontece com sua Agenda" },
  { id: "contato-suporte", label: "Atendimento e Suporte" },
];

export default function RefundPolicyPage() {
  return (
    <LegalDocumentShell
      currentPath="/reembolso"
      badgeLabel="Reembolso & Cancelamento • CDC"
      title="Política de Reembolso e Cancelamento"
      subtitle="Transparência total para sua assinatura do Marcaí Pro: cancele quando quiser pelo Portal do Cliente Stripe e conte com a garantia integral de arrependimento em 7 dias prevista no Código de Defesa do Consumidor."
      toc={TOC}
    >
      {/* Highlighted CDC 7-Day Guarantee Callout */}
      <div className="rounded-2xl border-2 border-[#7A00AA] bg-[#7A00AA]/5 p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7A00AA] text-[#FFFFFF]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#7A00AA]">
              Garantia Legal • Art. 49 do CDC (Lei nº 8.078/1990)
            </p>
            <h2 className="text-base font-extrabold text-[#282828] sm:text-lg">
              Direito de arrependimento em até {CDC_WITHDRAWAL_DAYS} dias
              corridos com reembolso de 100%
            </h2>
            <p className="text-sm leading-relaxed text-[#282828]/80">
              Na contratação online do plano <strong>Marcaí Pro</strong> (Mensal{" "}
              {BILLING_PLANS.PRO.monthly.priceLabel} ou Anual{" "}
              {BILLING_PLANS.PRO.yearly.priceLabel}), você pode desistir em até{" "}
              <strong>{CDC_WITHDRAWAL_DAYS} (sete) dias corridos</strong>{" "}
              contados da data da contratação e receber a devolução integral do
              valor pago, sem multas ou burocracia.
            </p>
          </div>
        </div>
      </div>

      <LegalSection
        id="cdc-7-dias"
        number="01"
        title="Direito de Arrependimento em 7 Dias (CDC — Art. 49)"
      >
        <p>
          Em estrito cumprimento ao{" "}
          <strong>Art. 49 do Código de Defesa do Consumidor (Lei nº 8.078/1990)</strong>,
          todo assinante que contratar o plano <strong>Marcaí Pro</strong> pela
          internet pode exercer o direito de arrependimento no prazo de{" "}
          <strong>{CDC_WITHDRAWAL_DAYS} (sete) dias corridos</strong> a partir
          da confirmação do pagamento inicial.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Valor reembolsado:</strong> 100% (cem por cento) do valor
            efetivamente pago na contratação (seja no plano Mensal de{" "}
            {BILLING_PLANS.PRO.monthly.priceLabel} ou no plano Anual de{" "}
            {BILLING_PLANS.PRO.yearly.priceLabel}).
          </li>
          <li>
            <strong>Sem justificativa obrigatória:</strong> não exigimos
            explicações ou formulários extensos para processar seu pedido dentro
            do prazo legal.
          </li>
          <li>
            <strong>Encerramento imediato do Pro:</strong> assim que o reembolso
            de arrependimento for processado, a assinatura paga é cancelada e sua
            conta retorna imediatamente ao plano Gratuito.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="como-solicitar"
        number="02"
        title="Como Solicitar o Reembolso e Prazos de Estorno"
      >
        <p>
          Para solicitar o reembolso dentro do prazo de{" "}
          {CDC_WITHDRAWAL_DAYS} dias do CDC (ou reportar qualquer cobrança
          indevida):
        </p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Envie um e-mail para{" "}
            <a
              href={`mailto:${LEGAL_OPERATOR.supportEmail}?subject=Solicita%C3%A7%C3%A3o%20de%20Reembolso%20-%20Marca%C3%AD`}
              className="font-semibold text-[#7A00AA] hover:underline"
            >
              {LEGAL_OPERATOR.supportEmail}
            </a>{" "}
            com o assunto <em>&quot;Solicitação de Reembolso — Marcaí&quot;</em>
            ;
          </li>
          <li>
            Informe o <strong>e-mail cadastrado na sua conta Marcaí</strong>{" "}
            para localizarmos sua assinatura no Stripe com rapidez.
          </li>
        </ol>
        <p>
          <strong>Prazo de processamento:</strong> confirmaremos e emitiremos o
          estorno pelo <strong>Stripe</strong> em até{" "}
          <strong>5 (cinco) dias úteis</strong>. Após a emissão pelo Stripe, o
          crédito aparece na fatura do seu cartão de crédito conforme as regras
          do banco emissor — normalmente entre{" "}
          <strong>5 e 10 dias úteis</strong> ou em até 1 a 2 faturas
          subsequentes.
        </p>
      </LegalSection>

      <LegalSection
        id="cancelamento-continuo"
        number="03"
        title="Cancelamento Após 7 Dias (Autônomo e Sem Multa)"
      >
        <p>
          Você nunca fica preso a contratos de fidelidade. Após o prazo de{" "}
          {CDC_WITHDRAWAL_DAYS} dias, você pode cancelar a renovação automática
          da sua assinatura a qualquer momento em poucos cliques:
        </p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Acesse a página{" "}
            <Link
              href="/billing"
              className="font-semibold text-[#7A00AA] hover:underline"
            >
              Plano e Cobrança
            </Link>{" "}
            enquanto estiver conectado;
          </li>
          <li>
            Clique em <strong>Portal do Cliente Stripe</strong> (ou{" "}
            <em>Gerenciar assinatura no Stripe</em>);
          </li>
          <li>
            Selecione <strong>Cancelar plano</strong>.
          </li>
        </ol>
        <p>
          Ao cancelar por esse fluxo,{" "}
          <strong>nenhuma nova cobrança será efetuada</strong> e você continuará
          utilizando todos os recursos do <strong>Marcaí Pro</strong> até o
          último dia do ciclo já pago (mensal ou anual). Após o prazo legal de{" "}
          {CDC_WITHDRAWAL_DAYS} dias do CDC, não realizamos reembolsos
          proporcionais por frações não utilizadas do ciclo já iniciado, salvo
          nas hipóteses previstas na seção seguinte.
        </p>
      </LegalSection>

      <LegalSection
        id="renovacoes-duplicidade"
        number="04"
        title="Renovações Automáticas, Cobranças Indevidas e Falhas Graves"
      >
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Cobrança duplicada ou erro técnico de faturamento:</strong>{" "}
            qualquer cobrança em duplicidade ou realizada após um cancelamento
            devidamente confirmado será estornada integralmente (100%) assim que
            identificada ou comunicada ao suporte.
          </li>
          <li>
            <strong>Indisponibilidade grave comprovada:</strong> caso ocorra
            falha técnica prolongada atribuível exclusivamente ao Marcaí que
            inviabilize o uso da plataforma, analisaremos crédito proporcional ou
            reembolso mediante contato com o suporte.
          </li>
          <li>
            <strong>Antes de abrir contestação (chargeback) no banco:</strong>{" "}
            fale primeiro com{" "}
            <a
              href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
              className="font-semibold text-[#7A00AA] hover:underline"
            >
              {LEGAL_OPERATOR.supportEmail}
            </a>
            . Estornos diretos pelo Stripe costumam ser muito mais rápidos e
            evitam bloqueios automáticos de segurança na conta.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="dados-apos-cancelar"
        number="05"
        title="O que Acontece com sua Agenda ao Cancelar"
      >
        <p>
          <strong>Você não perde seus dados ao cancelar o Marcaí Pro.</strong>{" "}
          Quando o período pago se encerra (ou após reembolso de arrependimento),
          sua conta retorna automaticamente ao <strong>Plano Gratuito</strong>:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Todos os agendamentos já cadastrados continuam visíveis na grade
            semanal e na tabela, podendo ser editados ou excluídos normalmente;
          </li>
          <li>
            Caso o total de agendamentos salvos esteja acima do limite gratuito
            de <strong>{FREE_APPOINTMENT_LIMIT} agendamentos</strong>, basta
            excluir registros antigos ou reativar o Marcaí Pro para voltar a
            criar novos agendamentos;
          </li>
          <li>
            Os recursos exclusivos do Pro (como o Assistente Virtual com Copiloto
            IA) ficam pausados até uma eventual reativação.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="contato-suporte" number="06" title="Atendimento e Suporte">
        <p>
          Ficou com alguma dúvida sobre cobranças, prazos ou cancelamento? Nossa
          equipe está à disposição pelo e-mail{" "}
          <a
            href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
            className="font-semibold text-[#7A00AA] hover:underline"
          >
            {LEGAL_OPERATOR.supportEmail}
          </a>
          . Consulte também nossos{" "}
          <Link
            href="/termos"
            className="font-semibold text-[#7A00AA] hover:underline"
          >
            Termos de Uso
          </Link>{" "}
          e nossa{" "}
          <Link
            href="/privacidade"
            className="font-semibold text-[#7A00AA] hover:underline"
          >
            Política de Privacidade
          </Link>
          .
        </p>
      </LegalSection>
    </LegalDocumentShell>
  );
}
