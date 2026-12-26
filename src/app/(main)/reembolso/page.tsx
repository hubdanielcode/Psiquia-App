import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { LegalDocumentShell, LegalSection, type LegalTocItem } from "@/components/legal/legal-document-shell";
import { BILLING_PLANS, FREE_APPOINTMENT_LIMIT } from "@/modules/billing/domain/billing";
import { CDC_WITHDRAWAL_DAYS, LEGAL_OPERATOR } from "@/shared/content/legal";

export const metadata: Metadata = {
  title: "Política de Reembolso e Cancelamento — Psiquia",
  description:
    "Regras de cancelamento da assinatura Psiquia Pro e garantia do direito de arrependimento em 7 dias conforme o Código de Defesa do Consumidor (CDC).",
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
      subtitle="Transparência total para os planos Psiquia Pro e Psiquia Ultra (cartão recorrente ou Pix avulso): sem fidelidade e com garantia integral de arrependimento em 7 dias prevista no Código de Defesa do Consumidor."
      toc={TOC}
    >
      {/* Highlighted CDC 7-Day Guarantee Callout (Teal Positive Accent) */}
      <div className="mb-7 rounded-2xl border border-[#99F6E4] bg-[#ECFDFB] p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#0D9488] text-[#FFFFFF] shadow-[0_2px_8px_rgba(13,148,136,0.22)]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">Garantia Legal • Art. 49 do CDC (Lei nº 8.078/1990)</p>
            <h2 className="text-base font-semibold tracking-[-0.015em] text-[#0F1D3A] sm:text-lg">
              Direito de arrependimento em até {CDC_WITHDRAWAL_DAYS} dias corridos com reembolso de 100%
            </h2>
            <p className="text-sm leading-relaxed text-[#0F1D3A]/80">
              Na contratação online dos planos <strong>Psiquia Pro</strong> ({BILLING_PLANS.PRO.monthly.priceLabel}/mês ou{" "}
              {BILLING_PLANS.PRO.yearly.priceLabel}/ano) ou <strong>Psiquia Ultra</strong> ({BILLING_PLANS.ULTRA.monthly.priceLabel}/mês ou{" "}
              {BILLING_PLANS.ULTRA.yearly.priceLabel}/ano), via cartão ou Pix, você pode desistir em até{" "}
              <strong>{CDC_WITHDRAWAL_DAYS} (sete) dias corridos</strong> contados da data da contratação e receber a devolução integral do valor pago,
              sem multas ou burocracia.
            </p>
          </div>
        </div>
      </div>

      <div className="mb-7 rounded-2xl border border-[#005EFF]/20 bg-[#F5F8FD] p-5 text-sm leading-relaxed text-[#0F1D3A] sm:p-6">
        <h2 className="mb-1 text-base font-semibold">Consultas agendadas pela Vitrine</h2>
        <p>
          Nas consultas com comissão da plataforma, o reembolso solicitado pelo paciente ou concedido pelo psicólogo corresponde ao valor pago
          menos a comissão da Psiquia (20% no plano Pro ou 15% no Ultra), que não é reembolsável. Exemplo: em uma consulta de R$ 200,00 com
          comissão de 20%, o reembolso é de R$ 160,00. O reembolso é integral em caso de falha da plataforma ou quando a lei exigir.
        </p>
      </div>

      <LegalSection
        id="cdc-7-dias"
        number="01"
        title="Direito de Arrependimento em 7 Dias (CDC — Art. 49)"
      >
        <p>
          Em estrito cumprimento ao <strong>Art. 49 do Código de Defesa do Consumidor (Lei nº 8.078/1990)</strong>, todo assinante que contratar o
          plano <strong>Psiquia Pro</strong> pela internet pode exercer o direito de arrependimento no prazo de{" "}
          <strong>{CDC_WITHDRAWAL_DAYS} (sete) dias corridos</strong> a partir da confirmação do pagamento inicial.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Valor reembolsado:</strong> 100% (cem por cento) do valor efetivamente pago na contratação (seja no plano Mensal de{" "}
            {BILLING_PLANS.PRO.monthly.priceLabel} ou no plano Anual de {BILLING_PLANS.PRO.yearly.priceLabel}).
          </li>
          <li>
            <strong>Sem justificativa obrigatória:</strong> não exigimos explicações ou formulários extensos para processar seu pedido dentro do prazo
            legal.
          </li>
          <li>
            <strong>Encerramento imediato do Pro:</strong> assim que o reembolso de arrependimento for processado, a assinatura paga é cancelada e sua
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
          Para exercer o direito de arrependimento dentro do prazo de {CDC_WITHDRAWAL_DAYS} dias do CDC, você pode escolher entre duas opções fixas
          (sem reembolso parcial):
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Reembolso apenas do upgrade (Pro → Ultra):</strong> disponível em até {CDC_WITHDRAWAL_DAYS} dias da contratação do upgrade; devolve
            integralmente o valor do upgrade e retorna sua conta ao plano Psiquia Pro preservando o vencimento já pago.
          </li>
          <li>
            <strong>Reembolso total:</strong> disponível em até {CDC_WITHDRAWAL_DAYS} dias da contratação do plano; devolve integralmente todos os
            pagamentos do período (incluindo eventual upgrade) e retorna sua conta ao Plano Gratuito. Caso o pagamento do Pro seja estornado ou
            disputado (MED), o upgrade vinculado também é estornado automaticamente.
          </li>
        </ul>
        <p>Você pode solicitar diretamente na plataforma ou, como canal alternativo, por e-mail:</p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            <strong>Pela plataforma (recomendado):</strong> acesse{" "}
            <Link
              href="/planos"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              Plano e Cobrança
            </Link>{" "}
            e clique em <strong>Solicitar reembolso</strong> na opção desejada (upgrade ou total). Após aprovação da nossa equipe, o estorno é
            executado automaticamente via Stripe;
          </li>
          <li>
            <strong>Canal alternativo por e-mail:</strong> envie um e-mail para{" "}
            <a
              href={`mailto:${LEGAL_OPERATOR.supportEmail}?subject=Solicita%C3%A7%C3%A3o%20de%20Reembolso%20-%20Psiquia`}
              className="font-semibold text-[#005EFF] hover:underline"
            >
              {LEGAL_OPERATOR.supportEmail}
            </a>{" "}
            com o assunto <em>&quot;Solicitação de Reembolso — Psiquia&quot;</em> informando o <strong>e-mail cadastrado na sua conta</strong> e se
            deseja o reembolso apenas do upgrade ou total.
          </li>
        </ol>
        <p>
          <strong>Prazo de processamento:</strong> confirmaremos e emitiremos o estorno pelo <strong>Stripe</strong> em até{" "}
          <strong>5 (cinco) dias úteis</strong>. Após a emissão pelo Stripe:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Cartão:</strong> o crédito aparece na fatura conforme as regras do banco emissor — normalmente entre{" "}
            <strong>5 e 10 dias úteis</strong> ou em até 1 a 2 faturas subsequentes.
          </li>
          <li>
            <strong>Pix:</strong> a devolução é enviada diretamente à conta bancária de origem em poucos minutos após a emissão pelo Stripe (disponível
            em até 90 dias após o pagamento original).
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="cancelamento-continuo"
        number="03"
        title="Cancelamento Após 7 Dias (Autônomo e Sem Multa)"
      >
        <p>
          Você nunca fica preso a contratos de fidelidade. Para pagamentos via <strong>Pix</strong>, não existe renovação automática — basta não
          realizar novo pagamento após o vencimento. Para assinaturas no <strong>cartão</strong>, após o prazo de {CDC_WITHDRAWAL_DAYS} dias, você pode
          cancelar a renovação automática a qualquer momento em poucos cliques:
        </p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Acesse a página{" "}
            <Link
              href="/planos"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              Plano e Cobrança
            </Link>{" "}
            enquanto estiver conectado;
          </li>
          <li>
            Clique em <strong>Portal do Cliente Stripe</strong> (ou <em>Gerenciar assinatura no Stripe</em>);
          </li>
          <li>
            Selecione <strong>Cancelar plano</strong>.
          </li>
        </ol>
        <p>
          Ao cancelar por esse fluxo, <strong>nenhuma nova cobrança será efetuada</strong> e você continuará utilizando todos os recursos do{" "}
          <strong>Psiquia Pro</strong> até o último dia do ciclo já pago (mensal ou anual). Após o prazo legal de {CDC_WITHDRAWAL_DAYS} dias do CDC,
          não realizamos reembolsos proporcionais por frações não utilizadas do ciclo já iniciado, salvo nas hipóteses previstas na seção seguinte.
        </p>
      </LegalSection>

      <LegalSection
        id="renovacoes-duplicidade"
        number="04"
        title="Renovações Automáticas, Cobranças Indevidas e Falhas Graves"
      >
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Cobrança duplicada ou erro técnico de faturamento:</strong> pagamentos em duplicidade (como cartão ativo e Pix ao mesmo tempo ou
            dois QR Codes Pix do mesmo período) são estornados automaticamente pelo Stripe; qualquer outra cobrança indevida será estornada
            integralmente (100%) assim que identificada ou comunicada ao suporte.
          </li>
          <li>
            <strong>Indisponibilidade grave comprovada:</strong> caso ocorra falha técnica prolongada atribuível exclusivamente ao Psiquia que
            inviabilize o uso da plataforma, analisaremos crédito proporcional ou reembolso mediante contato com o suporte.
          </li>
          <li>
            <strong>Antes de abrir contestação (chargeback no cartão ou MED no Pix) no banco:</strong> fale primeiro com{" "}
            <a
              href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
              className="font-semibold text-[#005EFF] hover:underline"
            >
              {LEGAL_OPERATOR.supportEmail}
            </a>
            . Estornos diretos pelo Stripe costumam ser muito mais rápidos. Em caso de estorno ou disputa (MED/chargeback), o período pago
            correspondente é removido automaticamente (no caso de estorno ou disputa do upgrade Pro → Ultra via Pix, a conta retorna ao plano Pro
            mantendo o vencimento já pago).
          </li>
          <li>
            <strong>Consultas da Vitrine (somente Pix):</strong> a 1ª consulta paga pela Vitrine é cobrada exclusivamente via Pix. Em caso de
            reembolso solicitado pelo paciente ou concedido pelo psicólogo, devolve-se o valor pago menos a comissão da Psiquia (20% no plano Pro ou
            15% no Ultra), salvo falha da plataforma ou exigência legal (quando o estorno é integral). Em caso de contestação Pix (MED) no banco em
            que o pagador ganhe, a parte líquida recebida pelo psicólogo é revertida da sua conta Stripe, mesmo após a realização da consulta.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="dados-apos-cancelar"
        number="05"
        title="O que Acontece com sua Agenda ao Cancelar"
      >
        <p>
          <strong>Você não perde seus dados ao cancelar o Psiquia Pro.</strong> Quando o período pago se encerra (ou após reembolso de
          arrependimento), sua conta retorna automaticamente ao <strong>Plano Gratuito</strong>:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Todos os agendamentos já cadastrados continuam visíveis na grade semanal e na tabela, podendo ser editados ou excluídos normalmente;
          </li>
          <li>
            Caso o total de agendamentos salvos esteja acima do limite gratuito de <strong>{FREE_APPOINTMENT_LIMIT} agendamentos</strong>, basta
            excluir registros antigos ou reativar o Psiquia Pro para voltar a criar novos agendamentos;
          </li>
          <li>Os recursos exclusivos do Pro (como o Assistente Virtual com Copiloto IA) ficam pausados até uma eventual reativação.</li>
        </ul>
      </LegalSection>

      <LegalSection
        id="contato-suporte"
        number="06"
        title="Atendimento e Suporte"
      >
        <p>
          Ficou com alguma dúvida sobre cobranças, prazos ou cancelamento? Nossa equipe está à disposição pelo e-mail{" "}
          <a
            href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
            className="font-semibold text-[#005EFF] hover:underline"
          >
            {LEGAL_OPERATOR.supportEmail}
          </a>
          . Consulte também nossos{" "}
          <Link
            href="/termos"
            className="font-semibold text-[#005EFF] hover:underline"
          >
            Termos de Uso
          </Link>{" "}
          e nossa{" "}
          <Link
            href="/privacidade"
            className="font-semibold text-[#005EFF] hover:underline"
          >
            Política de Privacidade
          </Link>
          .
        </p>
      </LegalSection>
    </LegalDocumentShell>
  );
}
