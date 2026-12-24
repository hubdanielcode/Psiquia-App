import type { Metadata } from "next";
import { getPublicDirectoryProfessionals } from "@/actions/directory";
import { getCurrentUserAccessContext } from "@/modules/authentication/application/professional-access.application";
import { DirectoryWorkspace } from "@/components/directory/directory-workspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Encontre Psicólogos Online e Presenciais | Psiquia",
  description:
    "Encontre psicólogos verificados com CRP, confira especialidades, abordagens e valores, e agende sua sessão online ou presencial em segundos.",
  openGraph: {
    title: "Encontre Psicólogos Online e Presenciais | Psiquia",
    description: "Diretório de psicólogos com agenda online em tempo real. Escolha o profissional ideal e marque sua sessão sem burocracia.",
    type: "website",
  },
};

interface DirectoryPageProps {
  searchParams: Promise<{
    q?: string;
    especialidade?: string;
    specialty?: string;
    abordagem?: string;
    approach?: string;
    modalidade?: string;
    modality?: string;
    estado?: string;
    state?: string;
    cidade?: string;
    city?: string;
  }>;
}

export default async function PublicDirectoryPage({ searchParams }: DirectoryPageProps) {
  const [params, professionals, access] = await Promise.all([
    searchParams,
    getPublicDirectoryProfessionals({}),
    getCurrentUserAccessContext().catch(() => null),
  ]);

  const joinDirectoryHref = !access
    ? "/entrar?modo=cadastro"
    : access.canAccessProfessional
      ? "/divulgacao"
      : "/perfil";

  return (
    <div className="min-h-[calc(100vh-3.75rem)] bg-[#F5F8FD] pb-20">
      <DirectoryWorkspace
        professionals={professionals}
        initialQ={params.q ?? ""}
        initialSpecialty={params.especialidade ?? params.specialty ?? "ALL"}
        initialModality={params.modalidade ?? params.modality ?? "ALL"}
        initialState={params.estado ?? params.state ?? "ALL"}
        initialCity={params.cidade ?? params.city ?? ""}
        joinDirectoryHref={joinDirectoryHref}
      />
    </div>
  );
}
