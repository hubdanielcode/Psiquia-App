import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock3, ShieldAlert, ShieldCheck, FileWarning } from "lucide-react";
import { getCurrentUserAccessContext } from "@/lib/professional-access.server";
import { formatCrpRegistryLabel } from "@/lib/crp-validation";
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
                  O documento enviado não passou na verificação. O painel do psicólogo fica bloqueado até que um
                  documento válido seja aprovado — é o que garante que só profissionais registrados no CRP atendam
                  pela plataforma.
                </p>
                <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
                  Reenvie a foto ou o PDF da sua Carteira de Identidade Profissional (CIP) ou da certidão oficial do
                  CRP/CFP. O nome e o número do CRP precisam estar legíveis.
                </p>
              </>
            ) : (
              <>
                <p>
                  Recebemos seu CRP e os documentos. Enquanto a verificação não é aprovada, o painel, a agenda, os
                  pacientes e a emissão de recibos ficam bloqueados — evitando que atendimentos sejam marcados antes da
                  confirmação do registro.
                </p>
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  Você não precisa fazer nada agora. Assim que a análise terminar, o acesso é liberado automaticamente
                  e você recebe um e-mail de confirmação.
                </p>
              </>
            )}

            <div className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD] p-4">
              <p className="flex items-center gap-2 font-semibold text-[#0F1D3A]">
                <ShieldCheck className="h-4 w-4 text-[#005EFF]" aria-hidden="true" />
                O que você ainda pode fazer
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[#51607A]">
                <li>Atualizar seus dados pessoais e reenviar documentos em Perfil.</li>
                <li>Acompanhar suas consultas como paciente em Minhas Consultas.</li>
                <li>Falar com o suporte se a análise demorar mais que o esperado.</li>
              </ul>
            </div>

            {rejected && (
              <p className="flex items-start gap-2 text-xs text-[#51607A]">
                <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Dica: fotos com reflexo, cortadas ou com o número do CRP ilegível são a principal causa de recusa.
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild className="rounded-xl">
              <Link href={rejected ? "/perfil#crp" : "/perfil"}>{rejected ? "Reenviar documento" : "Ver meu perfil"}</Link>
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
