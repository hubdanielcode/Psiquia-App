import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { getPublicDirectoryProfessionals } from "@/actions/directory";
import { DirectoryFilters } from "@/components/directory/directory-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/assistant-utils";
import { formatLocationLabel } from "@/lib/directory-utils";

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
  const params = await searchParams;
  const professionals = await getPublicDirectoryProfessionals({
    q: params.q,
    specialty: params.specialty,
    approach: params.approach,
    modality: params.modality,
    state: params.state,
  });

  return (
    <div className="min-h-[calc(100vh-3.75rem)] bg-[#F7F6FA] pb-20">
      {/* Hero */}
      <section className="border-b border-[#E4E2EE] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="max-w-3xl space-y-4">
            <Badge
              variant="secondary"
              className="gap-1.5 rounded-full bg-[#7A00AA]/10 px-3 py-1 text-xs font-semibold text-[#7A00AA]"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Diretório Público • Profissionais com CRP
            </Badge>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#1E1B29] sm:text-4xl">
              Encontre o psicólogo ideal e agende sua sessão em minutos
            </h1>
            <p className="text-base leading-relaxed text-[#5B566E]">
              Filtre por especialidade, modalidade de atendimento ou estado. Veja os
              horários disponíveis em tempo real e marque diretamente na agenda do
              profissional.
            </p>
          </div>

          <div className="mt-8">
            <DirectoryFilters
              initialQ={params.q ?? ""}
              initialSpecialty={params.specialty ?? "ALL"}
              initialModality={params.modality ?? "ALL"}
              initialState={params.state ?? "ALL"}
            />
          </div>
        </div>
      </section>

      {/* Results */}
      <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-[#5B566E]">
            {professionals.length === 0
              ? "Nenhum profissional encontrado com os filtros atuais."
              : professionals.length === 1
                ? "1 profissional disponível para agendamento"
                : `${professionals.length} profissionais disponíveis para agendamento`}
          </p>
          <Link
            href="/auth?mode=signup"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7A00AA] hover:underline"
          >
            <UserPlus className="h-3.5 w-3.5" />
            É psicólogo(a)? Apareça neste diretório
          </Link>
        </div>

        {professionals.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E2EE] bg-white p-10 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA]/10 text-[#7A00AA]">
              <Sparkles className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-[#1E1B29]">
              Ainda estamos conectando profissionais para esta busca
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#5B566E]">
              Tente limpar os filtros para ver psicólogos com atendimento online em todo o
              Brasil, ou cadastre seu consultório se você for profissional de psicologia.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button asChild variant="outline" className="rounded-xl">
                <Link href="/psicologos">Ver todos os profissionais</Link>
              </Button>
              <Button asChild className="rounded-xl">
                <Link href="/auth?mode=signup">Cadastrar meu perfil profissional</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {professionals.map((pro) => {
              const initials = pro.displayName
                .split(" ")
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase())
                .join("");

              return (
                <article
                  key={pro.slug}
                  className="flex flex-col justify-between rounded-2xl border border-[#E4E2EE] bg-white p-5 shadow-[0_6px_22px_rgba(30,27,41,0.04)] transition-all hover:border-[#7A00AA]/35 hover:shadow-[0_12px_30px_rgba(122,0,170,0.08)]"
                >
                  <div className="space-y-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#7A00AA]/10 text-sm font-extrabold text-[#7A00AA]">
                        {pro.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={pro.avatarUrl}
                            alt={`Foto de ${pro.displayName}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          initials || "PS"
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-base font-bold text-[#1E1B29]">
                          {pro.displayName}
                        </h2>
                        {pro.professionalTitle && (
                          <p className="truncate text-xs font-medium text-[#5B566E]">
                            {pro.professionalTitle}
                          </p>
                        )}
                        {pro.professionalRegistry && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {pro.professionalRegistry}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-[#5B566E]">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                        <span className="truncate">
                          {formatLocationLabel(pro.city, pro.state, pro.modality)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                        <span>Sessão de {pro.slotDurationMinutes} min</span>
                        {typeof pro.defaultBookingPriceCents === "number" &&
                          pro.defaultBookingPriceCents > 0 && (
                            <span className="ml-auto font-bold text-[#1E1B29]">
                              {formatBRL(pro.defaultBookingPriceCents)}
                            </span>
                          )}
                      </div>
                    </div>

                    {pro.approach && (
                      <p className="text-xs font-medium text-[#1E1B29]/80">
                        Abordagem:{" "}
                        <span className="font-semibold text-[#7A00AA]">{pro.approach}</span>
                      </p>
                    )}

                    {pro.specialties.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {pro.specialties.slice(0, 4).map((spec) => (
                          <Badge
                            key={spec}
                            variant="secondary"
                            className="rounded-full bg-[#F3EFFA] px-2.5 py-0.5 text-[11px] font-medium text-[#4A2574]"
                          >
                            {spec}
                          </Badge>
                        ))}
                        {pro.specialties.length > 4 && (
                          <Badge
                            variant="outline"
                            className="rounded-full px-2 py-0.5 text-[11px] text-[#5B566E]"
                          >
                            +{pro.specialties.length - 4}
                          </Badge>
                        )}
                      </div>
                    )}

                    {pro.bookingDescription && (
                      <p className="line-clamp-3 text-xs leading-relaxed text-[#5B566E]">
                        {pro.bookingDescription}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 border-t border-[#F0EEF7] pt-4">
                    <Button asChild className="h-10 w-full gap-2 rounded-xl font-semibold">
                      <Link href={`/agendar/${pro.slug}?src=marketplace`}>
                        <Calendar className="h-4 w-4" />
                        Ver horários e agendar
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
