import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock3, ShieldAlert, ShieldCheck, FileWarning, Mail } from "lucide-react";
import { prisma } from "@/shared/database/prisma";
import { getCurrentUserAccessContext } from "@/modules/authentication/application/professional-access.application";
import { formatCrpRegistryLabel } from "@/modules/directory/domain/crp-validation";
import { LEGAL_OPERATOR } from "@/shared/content/legal";
import { CrpResubmissionForm } from "@/components/psychologists/crp-resubmission-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "CRP em análise | Psiquia",
};

interface CrpPendingPageProps {
  searchParams: Promise<{ estado?: string }>;
}

/**
 * Landing page for a professional whose CRP has not been approved yet.
 *
 * Option A of the access policy: the workspace is not opened at all while the CRP is
 * `SUBMITTED` or `REJECTED`. This screen says why, what happens next, and where to resend the
 * document — instead of bouncing the user back to `/consultas` with no explanation.
 */
export default async function CrpPendingPage({ searchParams }: CrpPendingPageProps) {
  const access = await getCurrentUserAccessContext();
  if (!access) {
    redirect("/entrar?modo=entrar&sessao=invalida");
  }

  // Admin or already-approved professional: there is nothing to wait for.
  if (access.isAdmin || access.canAccessProfessional) {
    redirect("/painel");
  }

  const { estado } = await searchParams;
  const rejected = estado === "rejeitado" || access.professionalDenial === "CRP_REJECTED";

  // A patient (or an account without a CRP) has no business on this screen.
  if (access.professionalDenial === "NOT_A_PROFESSIONAL") {
    redirect("/consultas");
  }

  // A professional who has not submitted documents yet must upload them in `/ativar-psicologo`.
  if (access.professionalDenial === "CRP_UNSUBMITTED") {
    redirect("/ativar-psicologo");
  }

  const configMeta = await prisma.clinicScheduleConfig.findUnique({
    where: { userId: access.userId },
    select: {
      crpCode: true,
      crpRejectionReason: true,
      crpDocumentName: true,
      identityDocumentName: true,
    },
  });

  const title = rejected ? "Seu CRP não foi aprovado" : "Seu CRP está em análise";
  const Icon = rejected ? ShieldAlert : Clock3;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <Card className="rounded-3xl border-[#DFE6F2]">
        <CardContent className="p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <span
              className={
                rejected
                  ? "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-600"
                  : "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700"
              }
            >
              <Icon className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold text-[#0F1D3A]">{title}</h1>
              <p className="text-sm text-[#51607A]">
                {access.crpCode
                  ? `Registro informado: ${formatCrpRegistryLabel(access.crpCode)}`
                  : "Nenhum CRP cadastrado na sua conta."}
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-4 text-sm leading-relaxed text-[#0F1D3A]">
            {rejected ? (
              <>
                <p>
                  Os documentos enviados não passaram na verificação. O painel do psicólogo fica bloqueado até que um
                  envio válido seja aprovado — é o que garante que só profissionais registrados no CRP atendam pela
                  plataforma.
                </p>
                <CrpResubmissionForm
                  initialCrpCode={configMeta?.crpCode ?? access.crpCode ?? ""}
                  currentCrpDocumentName={configMeta?.crpDocumentName ?? null}
                  currentIdentityDocumentName={configMeta?.identityDocumentName ?? null}
                  rejectionReason={configMeta?.crpRejectionReason ?? null}
                />
              </>
            ) : (
              <>
                <p>
                  Recebemos seu CRP e os documentos. Enquanto a verificação não é aprovada, o painel, a agenda, os
                  pacientes e a emissão de recibos ficam bloqueados — evitando que atendimentos sejam marcados antes da
                  confirmação do registro.
                </p>
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  Não é possível reenviar documentos enquanto a análise está em andamento. Assim que a revisão terminar,
                  o acesso é liberado automaticamente. Se precisar corrigir algum dado ou arquivo, fale com o suporte em{" "}
                  <a
                    href={`mailto:${LEGAL_OPERATOR.supportEmail}`}
                    className="inline-flex items-center gap-1 font-semibold underline"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    {LEGAL_OPERATOR.supportEmail}
                  </a>
                  .
                </p>
              </>
            )}

            <div className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] p-4">
              <p className="flex items-center gap-2 font-semibold text-[#0F1D3A]">
                <ShieldCheck className="h-4 w-4 text-[#005EFF]" aria-hidden="true" />
                O que você ainda pode fazer
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[#51607A]">
                <li>Atualizar seus dados pessoais em Perfil.</li>
                <li>Acompanhar suas consultas como paciente em Minhas Consultas.</li>
                <li>
                  Falar com o suporte em{" "}
                  <a href={`mailto:${LEGAL_OPERATOR.supportEmail}`} className="font-medium text-[#005EFF] underline">
                    {LEGAL_OPERATOR.supportEmail}
                  </a>{" "}
                  se precisar de ajuda.
                </li>
              </ul>
            </div>

            {rejected && (
              <p className="flex items-start gap-2 text-xs text-[#51607A]">
                <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Dica: fotos com reflexo, cortadas ou com o número do CRP ou nome ilegíveis são a principal causa de recusa.
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild variant="outline" className="rounded-xl">
              <Link href="/perfil">Ver meu perfil</Link>
            </Button>
            <Button asChild variant="outline" className="rounded-xl">
              <Link href="/consultas">Ir para Minhas Consultas</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
