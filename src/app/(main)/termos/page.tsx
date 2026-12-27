import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocumentShell, LegalSection, type LegalTocItem } from "@/components/legal/legal-document-shell";
import { BILLING_PLANS, FOUNDER_MAX_SUBSCRIBERS, FREE_APPOINTMENT_LIMIT } from "@/modules/billing/domain/billing";
import { CDC_WITHDRAWAL_DAYS, LEGAL_OPERATOR } from "@/shared/content/legal";

export const metadata: Metadata = {
  title: "Termos de Uso — Psiquia",
  description: "Termos de Uso do Psiquia, incluindo regras de assinatura, renovação automática, cancelamento e responsabilidades.",
};

const TOC: readonly LegalTocItem[] = [
  { id: "aceitacao", label: "Aceitação e Objeto do Serviço" },
  { id: "conta", label: "Cadastro, Conta e Segurança" },
  { id: "assinatura", label: "Planos e Assinatura (Psiquia Pro)" },
  { id: "renovacao", label: "Renovação Automática e Cobrança" },
  { id: "cancelamento", label: "Cancelamento e Direito de Arrependimento" },
  { id: "pacientes", label: "Pacientes: Consultas, Pagamento e Reembolso" },
  { id: "dados-pacientes", label: "Dados de Pacientes e Assistente IA" },
  { id: "uso-aceitavel", label: "Uso Aceitável e Propriedade Intelectual" },
  { id: "responsabilidade", label: "Disponibilidade e Limitação de Responsabilidade" },
  { id: "alteracoes-foro", label: "Alterações, Lei Aplicável e Foro" },
];

export default function TermsOfUsePage() {
  return (
    <LegalDocumentShell
      currentPath="/termos"
      badgeLabel="Termos de Uso"
      title="Termos de Uso do Psiquia"
      subtitle="Estes Termos regem o acesso e o uso da plataforma Psiquia, incluindo a conta gratuita, os planos pagos Psiquia Pro e Psiquia Ultra (por assinatura no cartão ou pagamento avulso via Pix) e as regras de cancelamento."
      toc={TOC}
    >
      <LegalSection
        id="aceitacao"
        number="01"
        title="Aceitação e Objeto do Serviço"
      >
        <p>
          Ao criar uma conta, acessar ou utilizar o <strong>{LEGAL_OPERATOR.brandName}</strong>, operado por{" "}
          <strong>{LEGAL_OPERATOR.companyName}</strong>, você declara ter lido, compreendido e concordado integralmente com estes Termos de Uso, com a{" "}
          <Link
            href="/privacidade"
            className="font-semibold text-[#005EFF] hover:underline"
          >
            Política de Privacidade
          </Link>
          , com o{" "}
          <Link
            href="/dpa"
            className="font-semibold text-[#005EFF] hover:underline"
          >
            Acordo de Processamento de Dados (DPA)
          </Link>{" "}
          e com a{" "}
          <Link
            href="/reembolso"
            className="font-semibold text-[#005EFF] hover:underline"
          >
            Política de Reembolso e Cancelamento
          </Link>
          .
        </p>
        <p>
          O Psiquia é uma aplicação web de organização de agenda profissional em horário oficial de Brasília, projetada para agendamento semanal
          (08:00h às 20:00h), controle de status de pagamento e, no plano pago, recursos de Assistente Virtual e Copiloto IA.
        </p>
        <p>
          O uso da plataforma destina-se a maiores de 18 (dezoito) anos com plena capacidade civil ou representantes legalmente autorizados de pessoas
          jurídicas.
        </p>
      </LegalSection>

      <LegalSection
        id="conta"
        number="02"
        title="Cadastro, Conta e Segurança"
      >
        <p>
          Você pode criar sua conta usando endereço de e-mail e senha ou por meio de autenticação social com sua conta <strong>Google</strong>. Você
          se compromete a fornecer informações verídicas e mantê-las atualizadas.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>A guarda e a confidencialidade da sua senha e do acesso à sua conta Google são de sua exclusiva responsabilidade.</li>
          <li>
            Cada conta é pessoal e intransferível, sendo vedado o compartilhamento de credenciais que comprometa a segurança dos dados de terceiros.
          </li>
          <li>
            Em caso de suspeita de acesso não autorizado, redefina sua senha imediatamente e avise nosso suporte pelo e-mail{" "}
            <a
              href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
              className="font-semibold text-[#005EFF] hover:underline"
            >
              {LEGAL_OPERATOR.supportEmail}
            </a>
            .
          </li>
          <li>
            <strong>Exclusão de conta:</strong> você pode solicitar a exclusão definitiva em <strong>Meu Perfil</strong> (`/perfil`). Nenhuma conta
            pode ser excluída com valores pendentes, a pagar ou a receber (faturas em aberto, disputas, reembolsos em análise, saldos/repasses na
            Stripe Connect ou consultas pagas futuras). Para psicólogos com recebimento via Pix na Vitrine, a exclusão é liberada após{" "}
            <strong>80 dias</strong> do último Pix de consulta (prazo de segurança do MED), sendo possível cancelar a assinatura e sair da Vitrine
            imediatamente durante esse período.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="assinatura"
        number="03"
        title="Planos e Formas de Pagamento (Psiquia Pro e Ultra)"
      >
        <p>
          O Psiquia adota o modelo <em>freemium</em>, oferecendo os planos Gratuito, Psiquia Pro e Psiquia Ultra:
        </p>

        <div className="overflow-x-auto rounded-xl border border-[#E5E5E5]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E5] bg-[#E5E5E5]/30 text-[#282828]">
              <tr>
                <th className="px-4 py-3 font-extrabold">Plano</th>
                <th className="px-4 py-3 font-extrabold">Valor</th>
                <th className="px-4 py-3 font-extrabold">Modalidade</th>
                <th className="px-4 py-3 font-extrabold">Recursos incluídos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              <tr>
                <td className="px-4 py-3 font-bold text-[#282828]">{BILLING_PLANS.FREE.name}</td>
                <td className="px-4 py-3 tabular-nums font-semibold">{BILLING_PLANS.FREE.priceLabel}/mês</td>
                <td className="px-4 py-3">Indeterminado</td>
                <td className="px-4 py-3">Até {FREE_APPOINTMENT_LIMIT} agendamentos, grade semanal e tabela, controle manual de pagamento.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-bold text-[#005EFF]">{BILLING_PLANS.PRO.name} (Mensal / Anual)</td>
                <td className="px-4 py-3 tabular-nums font-semibold">
                  {BILLING_PLANS.PRO.monthly.regularPriceLabel}/mês ou {BILLING_PLANS.PRO.yearly.regularPriceLabel}/ano
                  <span className="mt-1 block text-[11px] font-normal text-[#51607A]">
                    Oferta de Fundador: {BILLING_PLANS.PRO.monthly.priceLabel} apenas na 1ª mensalidade (somente plano
                    mensal, exclusiva para as {FOUNDER_MAX_SUBSCRIBERS} primeiras assinaturas e desabilitada automaticamente
                    do site após o preenchimento).
                  </span>
                </td>
                <td className="px-4 py-3">Cartão (recorrente) ou Pix (avulso, sem renovação)</td>
                <td className="px-4 py-3">
                  Agendamentos ilimitados, prontuário criptografado, documentos em PDF, recibos, link público e Vitrine (comissão de 20% na 1ª sessão).
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-bold text-[#005EFF]">{BILLING_PLANS.ULTRA.name} (Mensal / Anual)</td>
                <td className="px-4 py-3 tabular-nums font-semibold">
                  {BILLING_PLANS.ULTRA.monthly.regularPriceLabel}/mês ou {BILLING_PLANS.ULTRA.yearly.regularPriceLabel}/ano
                  <span className="mt-1 block text-[11px] font-normal text-[#51607A]">
                    Oferta de Fundador: {BILLING_PLANS.ULTRA.monthly.priceLabel} apenas na 1ª mensalidade (somente plano
                    mensal, exclusiva para as {FOUNDER_MAX_SUBSCRIBERS} primeiras assinaturas e desabilitada automaticamente
                    do site após o preenchimento).
                  </span>
                </td>
                <td className="px-4 py-3">Cartão (recorrente) ou Pix (avulso, sem renovação)</td>
                <td className="px-4 py-3">
                  Tudo do Pro + Copiloto IA (Google Gemini), WhatsApp automático, Google Calendar/Meet e comissão reduzida de 15% na Vitrine.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p>
          Todos os pagamentos são processados exclusivamente pelo <strong>Stripe</strong>. Aceitamos <strong>cartão</strong> e <strong>Pix</strong>;{" "}
          <strong>não aceitamos boleto bancário</strong>. O Psiquia não armazena o número completo do seu cartão de crédito ou código de segurança (CVV).
        </p>
        <p>
          <strong>Vitrine de Psicólogos e Comissão de Intermediação:</strong> profissionais elegíveis podem optar por listar seu perfil na Vitrine de
          Psicólogos mediante aceite expresso e conta de recebimentos ativa no Stripe Connect. Sobre a primeira sessão paga de cada paciente novo
          incide comissão de intermediação definida conforme o plano efetivo do profissional na data do agendamento: 20% no plano Psiquia Pro (80%
          repassados ao profissional) ou 15% no plano Psiquia Ultra (85% repassados ao profissional). A comissão incide se, e somente se, o
          profissional estiver listado na Vitrine (com aceite ativo e Stripe Connect habilitado) e o paciente não possuir
          cadastro ou consulta anterior com esse profissional na plataforma, mesmo quando o agendamento for feito pelo
          link direto do profissional. A partir da segunda sessão do mesmo paciente, não há cobrança de comissão. Caso o
          profissional altere seu plano, a taxa aplicável às novas primeiras sessões passa a acompanhar automaticamente
          o plano ativo. A comissão de intermediação não é devolvida em caso de cancelamento, remarcação ou qualquer
          outra ação promovida pelo profissional.
        </p>
        <p>
          <strong>Sobre pacientes que você já atende:</strong> Só ficam isentos de comissão o paciente ou consulta que
          você cadastrou na plataforma ANTES de o seu perfil entrar na Vitrine, ou quem já tenha pago uma consulta com
          você por aqui. Pacientes que já eram seus fora da plataforma, mas não foram cadastrados antes, são tratados
          como novos e a primeira consulta agendada pelo link público ou pela Vitrine terá comissão.{" "}
          <strong>
            Cadastrar depois não isenta. Cadastre seus pacientes, de preferência com CPF, ANTES de entrar na Vitrine.
          </strong>
        </p>
        <p>
          <strong>Reembolso e psicólogo:</strong> a plataforma não se responsabiliza por reembolsos, salvo em casos de
          erro do sistema. Nenhuma decisão do profissional devolve ou reduz a comissão. No reembolso pedido pelo
          paciente ou concedido pelo profissional, o paciente recebe o valor pago menos a comissão, e o profissional
          devolve apenas a parte que recebeu. Em uma consulta de R$ 200,00 com comissão de 20%, o paciente recebe R$
          160,00.
        </p>
      </LegalSection>

      <LegalSection
        id="renovacao"
        number="04"
        title="Renovação Automática (Cartão), Pagamento Avulso (Pix) e Reajustes"
      >
        <p>
          <strong>Assinatura no cartão (renovação automática):</strong> ao contratar o plano <strong>Psiquia Pro</strong> ou{" "}
          <strong>Psiquia Ultra</strong> (Mensal ou Anual) por cartão, sua assinatura será <strong>renovada automaticamente</strong> ao término de cada
          ciclo de cobrança, pelo mesmo período e valor vigente, salvo se você cancelar antes da data de renovação pelo Portal do Cliente Stripe.
        </p>
        <p>
          <strong>Pagamento avulso via Pix (sem renovação automática):</strong> pagamentos via Pix concedem acesso ao plano escolhido por{" "}
          <strong>1 mês</strong> ou <strong>1 ano de calendário</strong> (no horário de Brasília), sem renovação automática e sem renovação
          antecipada do mesmo plano. Ao vencer, a conta retorna automaticamente ao Plano Gratuito até que você realize um novo pagamento. Enquanto um
          plano Pro pago via Pix estiver ativo, é possível fazer upgrade para o Ultra mediante pagamento da diferença fixa (R$ 30,00 no mensal ou R$
          288,00 no anual), mantendo a mesma data de vencimento. Pagamentos em duplicidade (cartão ativo + Pix ou segundo Pix do mesmo período) são
          estornados automaticamente.
        </p>
        <p>
          A data de vencimento ou da próxima renovação fica sempre visível na página{" "}
          <Link
            href="/planos"
            className="font-semibold text-[#005EFF] hover:underline"
          >
            Plano e Cobrança
          </Link>{" "}
          (e, para assinaturas no cartão, também no Portal do Cliente Stripe).
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Falha na cobrança:</strong> caso a renovação não seja aprovada pela operadora (status <em>Pagamento pendente</em> ou{" "}
            <em>Em atraso</em>), o Stripe poderá realizar novas tentativas automáticas. Persistindo a pendência, o acesso aos recursos Pro será
            suspenso e a conta retornará ao plano Gratuito até a regularização do método de pagamento.
          </li>
          <li>
            <strong>Reajustes de preço:</strong> poderemos atualizar os preços das assinaturas mediante aviso prévio mínimo de{" "}
            <strong>30 (trinta) dias</strong> antes do início do próximo ciclo de cobrança. Caso não concorde com o novo valor, você poderá cancelar
            antes da renovação sem qualquer ônus.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="cancelamento"
        number="05"
        title="Cancelamento e Direito de Arrependimento"
      >
        <p>
          Para assinaturas no <strong>cartão</strong>, você pode cancelar a qualquer momento, sem multa e sem fidelidade, diretamente pelo{" "}
          <strong>Portal do Cliente Stripe</strong> acessível em{" "}
          <Link
            href="/planos"
            className="font-semibold text-[#005EFF] hover:underline"
          >
            Plano e Cobrança
          </Link>
          . Para períodos pagos via <strong>Pix</strong>, não existe renovação automática a cancelar — basta não realizar novo pagamento após o
          vencimento.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Efeito do cancelamento e estorno/disputa:</strong> ao cancelar a assinatura no cartão fora do prazo de arrependimento, a renovação
            automática é interrompida imediatamente e você mantém acesso até o último dia do ciclo já pago. Em caso de estorno ou disputa (chargeback
            no cartão ou MED no Pix), o período pago correspondente é removido imediatamente (no caso de estorno ou disputa apenas do upgrade Pro →
            Ultra via Pix, a conta retorna ao plano Pro preservando o vencimento já pago).
          </li>
          <li>
            <strong>Retorno ao plano Gratuito:</strong> após o fim do ciclo pago, seus agendamentos já salvos permanecem intactos e acessíveis para
            leitura, edição e exclusão; apenas a criação de novos agendamentos respeitará o limite de {FREE_APPOINTMENT_LIMIT} registros do plano
            Gratuito.
          </li>
          <li>
            <strong>Direito de arrependimento (CDC — {CDC_WITHDRAWAL_DAYS} dias):</strong> na contratação online de planos pagos ou upgrades, você
            pode exercer o direito de arrependimento em até <strong>{CDC_WITHDRAWAL_DAYS} dias corridos</strong> com reembolso integral (100%), nos
            termos do Art. 49 do Código de Defesa do Consumidor — escolhendo entre reembolso apenas do upgrade (voltando ao Pro) ou reembolso total
            (devolvendo todos os pagamentos do período e voltando ao Gratuito), sem reembolso parcial. O pedido pode ser feito diretamente em{" "}
            <Link
              href="/planos"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              Plano e Cobrança
            </Link>{" "}
            ou por e-mail ao suporte. Consulte todos os detalhes na nossa{" "}
            <Link
              href="/reembolso"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              Política de Reembolso e Cancelamento
            </Link>
            .
          </li>
          <li>
            <strong>Consultas agendadas pela Vitrine:</strong> na 1ª consulta paga pela Vitrine (somente via Pix), o reembolso solicitado pelo
            paciente ou concedido pelo psicólogo corresponde ao valor pago menos a comissão da Psiquia (20% no plano Pro ou 15% no Ultra), que não é
            reembolsável. O reembolso é integral em caso de falha da plataforma ou quando a lei exigir. Em caso de contestação Pix (MED) no banco em
            que o pagador ganhe, a parte líquida recebida pelo psicólogo é revertida da sua conta Stripe, mesmo após a realização da consulta.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="pacientes"
        number="06"
        title="Pacientes: Consultas, Pagamento e Reembolso"
      >
        <p>
          Esta seção se aplica a pacientes que agendam consultas pela plataforma. Na primeira consulta paga pela Vitrine, o pagamento é feito{" "}
          <strong>exclusivamente via Pix</strong> no checkout da Stripe, e o horário fica reservado por 30 minutos enquanto o pagamento é concluído.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Reembolso:</strong> nas consultas com comissão da plataforma, o reembolso solicitado pelo paciente ou concedido pelo psicólogo
            corresponde ao valor pago menos a comissão da Psiquia (20% no plano Pro ou 15% no Ultra do psicólogo), que não é reembolsável.
            Exemplo: em uma consulta de R$ 200,00 com comissão de 20%, o reembolso é de R$ 160,00.
          </li>
          <li>
            <strong>Reembolso integral:</strong> o valor total é devolvido em caso de falha da plataforma ou quando a lei exigir.
          </li>
          <li>
            <strong>Como pedir:</strong> envie o pedido para {LEGAL_OPERATOR.supportEmail}, informando o nome do psicólogo e a data da consulta.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="dados-pacientes"
        number="07"
        title="Dados de Pacientes e Assistente Virtual (IA)"
      >
        <p>
          Ao inserir informações de pacientes ou clientes na sua agenda (como nome, data/horário, telefone/WhatsApp, valor da sessão e observações),
          você atua como <strong>Controlador</strong> desses dados nos termos da LGPD (Lei nº 13.709/2018), e o Psiquia atua como{" "}
          <strong>Operador</strong>, conforme detalhado no{" "}
          <Link
            href="/dpa"
            className="font-semibold text-[#005EFF] hover:underline"
          >
            Acordo de Processamento de Dados (DPA)
          </Link>
          .
        </p>
        <div className="rounded-xl border border-[#005EFF]/25 bg-[#005EFF]/5 p-4 text-xs leading-relaxed text-[#282828]">
          <p className="font-bold text-[#005EFF]">Aviso importante sobre prontuário e Inteligência Artificial</p>
          <p className="mt-1">
            O Psiquia é uma ferramenta administrativa de agenda e lembretes — <strong>não substitui prontuário eletrônico regulamentado</strong> nem
            presta aconselhamento médico, psicológico, jurídico ou financeiro. Recomendamos não armazenar diagnósticos, CID ou históricos clínicos
            sensíveis no campo &quot;Observações&quot;. As respostas e sugestões geradas pelo Copiloto IA (Google Gemini) no plano Pro devem sempre
            ser revisadas pelo profissional antes de qualquer ação ou envio ao paciente.
          </p>
        </div>
      </LegalSection>

      <LegalSection
        id="uso-aceitavel"
        number="08"
        title="Uso Aceitável e Propriedade Intelectual"
      >
        <p>
          Todo o código-fonte, design, agenda <strong>Psiquia</strong>, textos e interfaces da plataforma pertencem exclusivamente a{" "}
          {LEGAL_OPERATOR.companyName}, concedendo-se ao usuário licença limitada, revogável, não exclusiva e intransferível de uso durante a vigência
          da conta.
        </p>
        <p>É estritamente proibido:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Tentar burlar limites de plano, controles de autenticação, isolamento de dados ou mecanismos de segurança da plataforma;</li>
          <li>Realizar engenharia reversa, raspagem automatizada (scraping) ou sobrecarga intencional da infraestrutura;</li>
          <li>Utilizar o serviço para atividades ilícitas, spam ou tratamento de dados pessoais sem base legal válida.</li>
        </ul>
        <p>Os dados que você insere na sua agenda permanecem integralmente de sua titularidade.</p>
      </LegalSection>

      <LegalSection
        id="responsabilidade"
        number="09"
        title="Disponibilidade e Limitação de Responsabilidade"
      >
        <p>
          Empregamos boas práticas de engenharia e provedores em nuvem reconhecidos para manter o Psiquia disponível e seguro. Ainda assim, podem
          ocorrer janelas de manutenção programada ou indisponibilidades temporárias decorrentes de terceiros (provedores de nuvem, internet ou meios
          de pagamento).
        </p>
        <p>
          Na máxima extensão permitida pela legislação brasileira (respeitados os direitos irrenunciáveis do Código de Defesa do Consumidor), o
          Psiquia não se responsabiliza por danos indiretos, lucros cessantes decorrentes de faltas de pacientes, falhas na entrega de mensagens
          externas ou decisões clínicas tomadas pelo usuário.
        </p>
      </LegalSection>

      <LegalSection
        id="alteracoes-foro"
        number="10"
        title="Alterações nos Termos, Lei Aplicável e Foro"
      >
        <p>
          Podemos atualizar estes Termos para refletir melhorias do produto ou mudanças legais. Alterações relevantes serão destacadas com a nova data
          de atualização nesta página e, quando aplicável, informadas no painel do aplicativo. O uso continuado após a vigência das alterações implica
          concordância com a versão atualizada.
        </p>
        <p>
          Estes Termos são regidos pelas leis da <strong>República Federativa do Brasil</strong>. Fica eleito o foro da coagenda de{" "}
          <strong>{LEGAL_OPERATOR.jurisdictionCity}</strong>, salvo quando o usuário se enquadrar como consumidor, hipótese em que poderá optar pelo
          foro do seu domicílio (Art. 101, I, do CDC).
        </p>
      </LegalSection>
    </LegalDocumentShell>
  );
}
