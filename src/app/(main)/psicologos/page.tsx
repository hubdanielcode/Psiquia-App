import type { Metadata } from "next";
import { getPublicDirectoryProfessionals } from "@/actions/directory";
import { DirectoryWorkspace } from "@/components/directory/directory-workspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Encontre Psicólogos Online e Presenciais | Marcaí",
  description:
    "Encontre psicólogos verificados com CRP, confira especialidades, abordagens e valores, e agende sua sessão online ou presencial em segundos.",
  openGraph: {
    title: "Encontre Psicólogos Online e Presenciais | Marcaí",
    description:
      "Diretório de psicólogos com agenda online em tempo real. Escolha o profissional ideal e marque sua sessão sem burocracia.",
    type: "website",
  },
};

interface DirectoryPageProps {
  searchParams: Promise<{
    q?: string;
    specialty?: string;
    approach?: string;
    modality?: string;
    state?: string;
  }>;
}

export default async function PublicDirectoryPage({ searchParams }: DirectoryPageProps) {
  const [params, professionals] = await Promise.all([
    searchParams,
    getPublicDirectoryProfessionals({}),
  ]);

  return (
    <div className="min-h-[calc(100vh-3.75rem)] bg-[#F7F6FA] pb-20">
      <DirectoryWorkspace
        professionals={professionals}
        initialQ={params.q ?? ""}
        initialSpecialty={params.specialty ?? "ALL"}
        initialModality={params.modality ?? "ALL"}
        initialState={params.state ?? "ALL"}
      />
    </div>
  );
}
