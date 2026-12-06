import type { Metadata } from "next";
import Link from "next/link";
import {
  LegalDocumentShell,
  LegalSection,
  type LegalTocItem,
} from "@/components/legal/legal-document-shell";
import { LEGAL_OPERATOR, LEGAL_SUBPROCESSORS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Acordo de Processamento de Dados (DPA) — Marcaí",
  description:
    "Acordo de Processamento de Dados (DPA) sob a LGPD aplicável aos dados de pacientes inseridos por profissionais no Marcaí.",
};

const TOC: readonly LegalTocItem[] = [
  { id: "objeto-papeis", label: "Objeto e Papéis das Partes (LGPD)" },
  { id: "escopo-dados", label: "Escopo, Categorias e Dados Sensíveis" },
  { id: "obrigacoes-operador", label: "Obrigações do Marcaí (Operador)" },
  { id: "obrigacoes-controlador", label: "Obrigações do Usuário (Controlador)" },
  { id: "suboperadores", label: "Suboperadores Autorizados" },
  { id: "seguranca-toms", label: "Medidas Técnicas e Organizacionais" },
  { id: "incidentes", label: "Notificação de Incidentes de Segurança" },
  { id: "direitos-exclusao", label: "Assistência a Titulares e Exclusão" },
];

export default function DataProcessingAgreementPage() {
  return (
    <LegalDocumentShell
      currentPath="/dpa"
      badgeLabel="DPA • Proteção de Dados de Pacientes"
      title="Acordo de Processamento de Dados (DPA)"
      subtitle="Este Acordo integra os Termos de Uso do Marcaí e regula o tratamento de dados pessoais de pacientes e clientes inseridos na agenda pelo profissional usuário, em conformidade com a LGPD (Lei nº 13.709/2018)."
      toc={TOC}
    >
      <LegalSection
        id="objeto-papeis"
        number="01"
        title="Objeto e Papéis das Partes sob a LGPD"
      >
        <p>
          Ao cadastrar informações de seus pacientes ou clientes no{" "}
          <strong>{LEGAL_OPERATOR.brandName}</strong>, as partes assumem os
          seguintes papéis jurídicos definidos pela{" "}
          <strong>Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018)</strong>:
        </p>

        <div className="overflow-x-auto rounded-xl border border-[#E5E5E5]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E5E5] bg-[#E5E5E5]/30 text-[#282828]">
              <tr>
                <th className="px-4 py-3 font-extrabold">Parte</th>
                <th className="px-4 py-3 font-extrabold">Papel na LGPD</th>
                <th className="px-4 py-3 font-extrabold">Responsabilidade principal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              <tr className="align-top">
                <td className="px-4 py-3 font-bold text-[#282828]">
                  Você (Profissional / Clínica)
                </td>
                <td className="px-4 py-3 font-bold text-[#7A00AA]">
                  Controlador (Art. 5º, VI)
                </td>
                <td className="px-4 py-3 text-[#282828]/80">
                  Decide quais dados de pacientes inserir na agenda, define a
                  finalidade do atendimento, assegura a base legal adequada junto
                  ao paciente e responde às solicitações de seus titulares.
                </td>
              </tr>
              <tr className="align-top">
                <td className="px-4 py-3 font-bold text-[#282828]">
                  {LEGAL_OPERATOR.companyName} (Marcaí)
                </td>
                <td className="px-4 py-3 font-bold text-[#282828]">
                  Operador (Art. 5º, VII)
                </td>
                <td className="px-4 py-3 text-[#282828]/80">
                  Armazena e processa os dados de pacientes exclusivamente em
                  nome do Controlador, segundo as instruções expressas pelo uso
                  da plataforma, aplicando controles técnicos de segurança e
                  sigilo.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p>
          Este DPA permanece vigente durante todo o período em que o Marcaí
          tratar dados pessoais de pacientes em nome do Controlador.
        </p>
      </LegalSection>

      <LegalSection
        id="escopo-dados"
        number="02"
        title="Escopo do Tratamento, Categorias de Dados e Dados Sensíveis"
      >
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Natureza e finalidade:</strong> armazenamento seguro,
            exibição em grade semanal e tabela (UTC-3), edição/exclusão de
            horários, controle financeiro de status de pagamento e, no plano
            Marcaí Pro, geração de lembretes e assistência administrativa por IA
            a pedido do Controlador.
          </li>
          <li>
            <strong>Titulares dos dados:</strong> pacientes ou clientes atendidos
            pelo Controlador.
          </li>
          <li>
            <strong>Tipos de dados pessoais tratados:</strong> nome do paciente,
            data e horário da sessão, número de telefone/WhatsApp (opcional),
            valor da sessão (opcional), status de pagamento (pago/pendente) e
            observações administrativas inseridas pelo Controlador.
          </li>
        </ul>

        <div className="rounded-xl border border-[#7A00AA]/25 bg-[#7A00AA]/5 p-4 text-xs leading-relaxed text-[#282828]">
          <p className="font-bold text-[#7A00AA]">
            Restrição a Dados Pessoais Sensíveis de Saúde (Art. 5º, II e Art. 11 da LGPD)
          </p>
          <p className="mt-1">
            O Marcaí foi projetado exclusivamente para <strong>agendamento e
            organização financeira</strong>, não como prontuário eletrônico
            clínico. O Controlador compromete-se a <strong>não inserir dados
            clínicos sensíveis</strong> (como diagnósticos, CID, exames,
            prescrições ou histórico médico detalhado) no campo livre de
            &quot;Observações&quot;. Caso o Controlador opte por registrar
            informações de saúde mesmo assim, assume integral responsabilidade
            pelo cumprimento do Art. 11 da LGPD e das normas do respectivo
            conselho profissional.
          </p>
        </div>
      </LegalSection>

      <LegalSection
        id="obrigacoes-operador"
        number="03"
        title="Obrigações do Marcaí (Operador)"
      >
        <p>Na qualidade de Operador, o Marcaí obriga-se a:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Instruções documentadas:</strong> tratar os dados de
            pacientes exclusivamente para fornecer e manter a plataforma conforme
            as ações executadas pelo Controlador, nunca para fins próprios,
            comercialização ou publicidade;
          </li>
          <li>
            <strong>Confidencialidade:</strong> assegurar que qualquer pessoa ou
            prestador autorizado com acesso técnico potencial esteja sujeito a
            obrigação contratual ou legal de sigilo;
          </li>
          <li>
            <strong>Isolamento lógico:</strong> manter os registros de cada
            Controlador estritamente isolados por <code>userId</code>, impedindo
            acesso cruzado entre contas;
          </li>
          <li>
            <strong>Assistência razoável:</strong> auxiliar o Controlador no
            cumprimento de obrigações junto à ANPD e no atendimento a direitos de
            titulares quando não puderem ser exercidos diretamente pelo painel.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="obrigacoes-controlador"
        number="04"
        title="Obrigações do Usuário (Controlador)"
      >
        <p>Na qualidade de Controlador dos dados de seus pacientes, você declara e garante que:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Possui base legal válida sob a LGPD (ex.: execução de contrato de
            prestação de serviços, tutela da saúde ou consentimento) para
            registrar e gerenciar os dados de seus pacientes no Marcaí;
          </li>
          <li>
            Informa seus pacientes de forma transparente sobre o uso de software
            de agendamento de terceiros;
          </li>
          <li>
            Mantém suas credenciais de acesso protegidas e utiliza os recursos de
            edição e exclusão do painel para atender prontamente a pedidos de
            correção ou eliminação feitos por seus pacientes.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="suboperadores"
        number="05"
        title="Suboperadores Autorizados e Transferência Internacional"
      >
        <p>
          O Controlador concede autorização geral para que o Marcaí utilize os
          suboperadores essenciais listados abaixo (também descritos na{" "}
          <Link
            href="/privacidade#subprocessadores"
            className="font-semibold text-[#7A00AA] hover:underline"
          >
            Política de Privacidade
          </Link>
          ), todos sujeitos a compromissos equivalentes de segurança e proteção
          de dados:
        </p>

        <ul className="list-disc space-y-1.5 pl-5">
          {LEGAL_SUBPROCESSORS.map((sub) => (
            <li key={sub.name}>
              <strong>{sub.name}:</strong> {sub.role} ({sub.location}).
            </li>
          ))}
        </ul>

        <p>
          Eventuais transferências internacionais realizadas por esses
          suboperadores observam o Art. 33 da LGPD e cláusulas contratuais padrão
          de proteção de dados. Caso incluamos novos suboperadores relevantes para
          dados de pacientes, atualizaremos esta lista com aviso prévio.
        </p>
      </LegalSection>

      <LegalSection
        id="seguranca-toms"
        number="06"
        title="Medidas Técnicas e Organizacionais de Segurança (TOMs)"
      >
        <p>
          Em conformidade com o Art. 46 da LGPD, o Marcaí adota medidas técnicas
          e administrativas aptas a proteger os dados de pacientes contra acessos
          não autorizados e situações acidentais ou ilícitas:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Comunicação criptografada via <strong>HTTPS/TLS</strong> entre
            cliente, servidor e banco de dados PostgreSQL;
          </li>
          <li>
            <strong>Row-Level Security (RLS)</strong> habilitado em todas as
            tabelas do banco Supabase, com revogação total de acesso direto para
            papéis públicos (<code>anon</code> e <code>authenticated</code>);
          </li>
          <li>
            Validação de propriedade em nível de aplicação (<code>userId</code>)
            em todas as leituras, criações, alterações e exclusões de
            agendamentos;
          </li>
          <li>
            Autenticação com sessões JWT HttpOnly, proteção CSRF e hash{" "}
            <code>bcrypt</code> para senhas.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="incidentes"
        number="07"
        title="Notificação de Incidentes de Segurança"
      >
        <p>
          Caso o Marcaí tome conhecimento de um incidente de segurança confirmado
          que afete dados pessoais de pacientes sob custódia do Controlador,
          notificaremos o Controlador sem demora injustificada — buscando fazê-lo
          em até <strong>48 (quarenta e oito) horas úteis</strong> após a
          confirmação — fornecendo informações disponíveis sobre a natureza do
          incidente, os dados potencialmente afetados e as medidas de contenção
          adotadas, de modo a apoiar eventual comunicação à ANPD e aos titulares
          (Art. 48 da LGPD).
        </p>
      </LegalSection>

      <LegalSection
        id="direitos-exclusao"
        number="08"
        title="Assistência a Direitos de Titulares, Devolução e Exclusão"
      >
        <p>
          O Controlador pode visualizar, corrigir e excluir individualmente
          qualquer agendamento de paciente diretamente no painel do Marcaí a
          qualquer momento.
        </p>
        <p>
          Ao encerrar sua conta, o Controlador pode solicitar a exclusão
          definitiva de todos os dados de pacientes armazenados pelo e-mail{" "}
          <a
            href={`mailto:${LEGAL_OPERATOR.privacyEmail}`}
            className="font-semibold text-[#7A00AA] hover:underline"
          >
            {LEGAL_OPERATOR.privacyEmail}
          </a>
          . A eliminação nos bancos de dados ativos será concluída em até{" "}
          <strong>30 (trinta) dias</strong>, ressalvadas cópias de segurança
          criptografadas de rotação automática e obrigações legais de guarda.
        </p>
      </LegalSection>
    </LegalDocumentShell>
  );
}
