import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Check,
  Clock,
  CreditCard,
  FileText,
  HeartHandshake,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Video,
} from "lucide-react";
import { getCurrentUserAccessContext } from "@/modules/authentication/application/professional-access.application";
import { computeFounderOfferStatus } from "@/modules/billing/application/founder-offer.application";
import { prisma } from "@/shared/database";
import { DIRECTORY_SPECIALTIES } from "@/modules/directory/domain/directory-utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LegalFooter } from "@/components/layout/legal-footer";
import { PricingSection } from "@/components/billing/pricing-section";
import { FaqSection } from "@/components/faq/faq-section";
import { CalendarMockup } from "@/components/landing/calendar-mockup";
import { AnimatedMeshBackground, FadeInView, StaggerGroup, StaggerItem } from "@/components/motion/motion-primitives";

const PATIENT_QUICK_FILTERS = [
  { label: "Atendimento Online", href: "/psicologos?modalidade=ONLINE" },
  ...DIRECTORY_SPECIALTIES.map((specialty) => ({
    label: specialty,
    href: `/psicologos?especialidade=${encodeURIComponent(specialty)}`,
  })),
] as const;

const PATIENT_BENEFITS = [
  {
    id: "crp",
    icon: ShieldCheck,
    tone: "teal" as const,
    title: "Psicólogos com CRP verificado",
    description: "Perfis transparentes com registro profissional, abordagem terapêutica, especialidades e opção de atendimento online ou presencial.",
  },
  {
    id: "agendamento",
    icon: CalendarClock,
    tone: "blue" as const,
    title: "Agendamento simples e sem espera",
    description:
      "Consulte os horários livres em tempo real no horário oficial de Brasília e escolha o melhor momento para a sua sessão em poucos cliques.",
  },
  {
    id: "portal",
    icon: Video,
    tone: "neutral" as const,
    title: "Suas sessões e documentos reunidos",
    description:
      "Acompanhe próximas consultas, entre na sala de vídeo com facilidade e baixe laudos, atestados e declarações em PDF com privacidade.",
  },
] as const;

const SOCIAL_PROOF_METRICS = [
  { value: "4.200+", label: "Sessões acompanhadas com calma todo mês" },
  { value: "100%", label: "Psicólogos com registro CRP conferido" },
  { value: "4,9 ★", label: "Avaliação média de acolhimento e pontualidade" },
] as const;

const TESTIMONIALS = [
  {
    quote:
      "Eu adiava começar a terapia por não saber onde procurar. No Psiquia filtrei por atendimento online, vi o CRP e marquei minha primeira sessão em minutos.",
    author: "Beatriz N.",
    role: "Paciente · Atendimento Online",
    audience: "Paciente",
    rating: 5,
    avatar: "/images/testimonials/beatriz.jpg",
  },
  {
    quote: "Finalmente saí das planilhas soltas. Em poucos minutos sei quem confirmou a sessão e quem ainda está com pagamento pendente.",
    author: "Dra. Mariana C.",
    role: "Psicóloga Clínica · São Paulo",
    audience: "Psicóloga",
    rating: 5,
    avatar: "/images/testimonials/mariana.jpg",
  },
  {
    quote: "Ter o link da videochamada, o histórico das minhas consultas e minhas declarações em PDF num só lugar traz muita tranquilidade.",
    author: "Lucas R.",
    role: "Paciente · Belo Horizonte",
    audience: "Paciente",
    rating: 5,
    avatar: "/images/testimonials/lucas.jpg",
  },
] as const;

const TRUST_PILLARS = [
  {
    icon: BadgeCheck,
    tone: "teal" as const,
    eyebrow: "Ética profissional",
    title: "CRP conferido antes de publicar",
    description:
      "Todo psicólogo listado na vitrine passa por validação do registro no Conselho Regional de Psicologia antes de abrir horários ao público.",
  },
  {
    icon: Lock,
    tone: "blue" as const,
    eyebrow: "Proteção de dados (LGPD)",
    title: "Prontuário com criptografia AES-256-GCM",
    description:
      "Registros clínicos são criptografados com chave isolada por conta, banco com Row-Level Security e Modo Discreto para a rotina do consultório.",
  },
  {
    icon: Clock,
    tone: "neutral" as const,
    eyebrow: "Precisão de agenda",
    title: "Horário oficial de Brasília (UTC-3)",
    description: "Agendamentos, bloqueios e lembretes sincronizados no fuso oficial do Brasil, evitando desencontros entre paciente e psicólogo.",
  },
  {
    icon: HeartHandshake,
    tone: "teal" as const,
    eyebrow: "Acesso transparente",
    title: "100% gratuito para pacientes",
    description:
      "Pacientes buscam profissionais, reservam horários, acessam salas de atendimento e baixam documentos psicológicos sem nenhuma taxa de plataforma.",
  },
] as const;

const PSYCHOLOGIST_FEATURES = [
  {
    id: "grade",
    icon: CalendarClock,
    tone: "neutral" as const,
    title: "Grade Semanal Inteligente",
    description: "Horários configuráveis, destaque para o dia atual e bloqueio rápido de intervalos ou feriados.",
  },
  {
    id: "assistente",
    icon: Sparkles,
    tone: "blue" as const,
    title: "Assistente Virtual com IA (Ultra)",
    description: "Lembretes de sessões, cobranças no WhatsApp em 1 clique e copiloto Gemini para agendar ou reagendar.",
  },
  {
    id: "financeiro",
    icon: CreditCard,
    tone: "teal" as const,
    title: "Controle de Pagamentos Claro",
    description: "Veja em segundos o que já foi pago e o que está pendente, com acompanhamento mensal em reais e Pix.",
  },
  {
    id: "pacientes",
    icon: Users,
    tone: "neutral" as const,
    title: "Cadastro e Prontuário Seguro",
    description: "Centralize contatos, pacotes de sessões, histórico e prontuário criptografado de cada paciente.",
  },
  {
    id: "recibos",
    icon: FileText,
    tone: "teal" as const,
    title: "Recibos, Documentos e Link Público",
    description: "Emita recibos para o Receita Saúde, documentos psicológicos em PDF e apareça no diretório de psicólogos.",
  },
  {
    id: "seguranca",
    icon: ShieldCheck,
    tone: "neutral" as const,
    title: "Privacidade e LGPD por Padrão",
    description: "Banco PostgreSQL isolado com Row-Level Security, Modo Discreto e login seguro com Google ou e-mail.",
  },
] as const;

export default async function LandingPage() {
  const access = await getCurrentUserAccessContext();
  const isAuthenticated = Boolean(access);
  const isLoggedInPatient = Boolean(access && !access.canAccessProfessional);
  const founderOffer = !isLoggedInPatient
    ? await computeFounderOfferStatus(prisma, access?.userId).catch(() => undefined)
    : undefined;

  return (
    <div className="flex flex-col bg-[#F5F8FD] text-[#0F1D3A]">
      {/* Hero Section — Welcoming both Patients and Psychologists */}
      <section className="relative overflow-hidden border-b border-[#DFE6F2]">
        <AnimatedMeshBackground variant="light" />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-12 lg:px-8">
          <FadeInView className="space-y-6 lg:col-span-6">
            <Badge
              variant="blueSoft"
              className="px-3 py-1 text-xs font-semibold"
            >
              <HeartHandshake className="h-3.5 w-3.5 text-[#005EFF]" />
              Para pacientes e psicólogos • CRP verificado
            </Badge>

            <h1 className="text-4xl font-bold tracking-[-0.03em] text-[#001B5E] sm:text-5xl lg:leading-[1.08]">
              Cuidado psicológico com <span className="text-[#005EFF]">clareza e acolhimento</span>, em um só lugar.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#51607A] sm:text-lg">
              Um espaço seguro onde <strong className="font-semibold text-[#0F1D3A]">pacientes</strong> encontram psicólogos verificados e agendam
              suas sessões com facilidade — e <strong className="font-semibold text-[#0F1D3A]">psicólogos</strong> organizam sua rotina clínica com
              calma.
            </p>

            {/* Dual-Audience Entry Cards */}
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl border border-[#0D9488]/30 bg-white/95 p-4 shadow-(--shadow-sm) transition-all hover:border-[#0D9488]/55 hover:shadow-(--shadow-md)">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#0F766E]">
                    <HeartHandshake className="h-3.5 w-3.5" />
                    Sou Paciente
                  </span>
                  <p className="text-sm font-semibold text-[#0F1D3A]">Encontre seu psicólogo</p>
                  <p className="text-xs leading-relaxed text-[#51607A]">Veja perfis com CRP verificado e horários livres online ou presenciais.</p>
                </div>
                <Button
                  asChild
                  variant="teal"
                  size="default"
                  className="mt-4 w-full"
                >
                  <Link href="/psicologos">
                    <Search className="h-4 w-4" />
                    Encontrar psicólogo
                  </Link>
                </Button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-[#005EFF]/25 bg-white/95 p-4 shadow-(--shadow-sm) transition-all hover:border-[#005EFF]/50 hover:shadow-(--shadow-md)">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#005EFF]">
                    <CalendarClock className="h-3.5 w-3.5" />
                    Sou Psicólogo(a)
                  </span>
                  <p className="text-sm font-semibold text-[#0F1D3A]">Organize seu consultório</p>
                  <p className="text-xs leading-relaxed text-[#51607A]">Agenda semanal, pacientes, prontuário criptografado e Assistente IA.</p>
                </div>
                <Button
                  asChild
                  size="default"
                  className="mt-4 w-full"
                >
                  <Link href={isAuthenticated ? "/painel" : "/entrar?modo=cadastro"}>
                    {isAuthenticated ? "Abrir minha agenda" : "Criar conta gratuita"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-[#51607A]">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                100% gratuito para pacientes
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                Psicólogos com CRP conferido
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                Privacidade e LGPD por padrão
              </span>
            </div>
          </FadeInView>

          {/* Dual-Audience Interactive Product Showcase */}
          <div className="lg:col-span-6">
            <CalendarMockup />
          </div>
        </div>
      </section>

      {/* Dedicated Patient Experience Section */}
      <section
        id="para-pacientes"
        className="scroll-mt-16 border-b border-[#DFE6F2] bg-[#FFFFFF] py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <FadeInView className="mx-auto max-w-2xl text-center">
            <Badge
              variant="teal"
              className="gap-1.5 px-3 py-1 text-xs font-semibold"
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              Para Pacientes
            </Badge>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#001B5E]">Comece a cuidar de você no seu ritmo, sem burocracia</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#51607A] sm:text-base">
              Do primeiro contato ao acompanhamento das suas sessões, tudo foi desenhado para ser leve, claro e acolhedor.
            </p>
          </FadeInView>

          <StaggerGroup className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
            {PATIENT_BENEFITS.map((item) => {
              const Icon = item.icon;
              const iconBoxClass =
                item.tone === "teal"
                  ? "bg-[#ECFDFB] text-[#0F766E] border border-[#99F6E4]/80"
                  : item.tone === "blue"
                    ? "bg-[#EBF3FF] text-[#005EFF] border border-[#005EFF]/15"
                    : "bg-[#EBF0F8] text-[#001B5E] border border-[#DFE6F2]";

              return (
                <StaggerItem key={item.id}>
                  <div className="h-full rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/60 p-6 transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#C2D1E8] hover:bg-white hover:shadow-(--shadow-md)">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-[10px] ${iconBoxClass}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 text-base font-semibold tracking-[-0.015em] text-[#0F1D3A]">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#51607A]">{item.description}</p>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGroup>

          {/* Quick-Access Patient Filter Strip */}
          <FadeInView className="mt-8">
            <div className="flex flex-col gap-5 rounded-2xl border border-[#0D9488]/25 bg-[#F5F8FD] p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-[#001B5E]">Busque direto pelo que você precisa hoje:</p>
                <div className="flex flex-wrap items-center gap-2">
                  {PATIENT_QUICK_FILTERS.map((item) => (
                    <Link
                      key={item.label}
                      href={item.href}
                      className="rounded-full border border-[#DFE6F2] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F1D3A] transition-colors hover:border-[#005EFF]/40 hover:bg-[#EBF3FF] hover:text-[#004AD4]"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <Button
                  asChild
                  variant="teal"
                  size="lg"
                >
                  <Link href="/psicologos">
                    <Search className="h-4 w-4" />
                    Explorar psicólogos
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                >
                  <Link href={isAuthenticated ? "/consultas" : "/entrar?modo=entrar&proximo=/consultas"}>Minhas consultas</Link>
                </Button>
              </div>
            </div>
          </FadeInView>
        </div>
      </section>

      {/* Psychologist Features Section */}
      <section
        id="para-psicologos"
        className="scroll-mt-16 mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
      >
        <div
          id="recursos"
          className="scroll-mt-20"
        />
        <FadeInView className="mx-auto max-w-2xl text-center">
          <Badge
            variant="blueSoft"
            className="gap-1.5 px-3 py-1 text-xs font-semibold"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#005EFF]" />
            Para Psicólogos
          </Badge>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#001B5E]">Tudo o que sua prática clínica precisa, sem excessos</h2>
          <p className="mt-3 text-sm leading-relaxed text-[#51607A] sm:text-base">
            Ferramentas essenciais reunidas em uma interface silenciosa, rápida e confiável — para você focar no atendimento.
          </p>
        </FadeInView>

        <StaggerGroup className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {PSYCHOLOGIST_FEATURES.map((feature) => {
            const Icon = feature.icon;
            const iconBoxClass =
              feature.tone === "teal"
                ? "bg-[#ECFDFB] text-[#0F766E] border border-[#99F6E4]/80"
                : feature.tone === "blue"
                  ? "bg-[#EBF3FF] text-[#005EFF] border border-[#005EFF]/15"
                  : "bg-[#EBF0F8] text-[#001B5E] border border-[#DFE6F2]";

            return (
              <StaggerItem key={feature.id}>
                <div
                  id={feature.id === "assistente" ? "assistente" : undefined}
                  className="h-full rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-6 shadow-(--shadow-sm) transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#C2D1E8] hover:shadow-(--shadow-md)"
                >
                  <div className={`flex h-10 w-10 items-center justify-center rounded-[10px] ${iconBoxClass}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-5 text-base font-semibold tracking-[-0.015em] text-[#0F1D3A]">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#51607A]">{feature.description}</p>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerGroup>
      </section>

      {/* Metrics, Testimonials & Trust Pillars */}
      <section className="border-y border-[#DFE6F2] bg-[#FFFFFF] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <FadeInView className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#005EFF]">Acolhimento e confiança nos dois lados da sessão</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#001B5E] sm:text-3xl">
              Feito para proteger e valorizar o vínculo terapêutico
            </h2>
          </FadeInView>

          <StaggerGroup className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {SOCIAL_PROOF_METRICS.map((metric) => (
              <StaggerItem key={metric.label}>
                <div className="rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/75 px-5 py-4">
                  <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums text-[#001B5E]">{metric.value}</p>
                  <p className="mt-0.5 text-xs text-[#51607A]">{metric.label}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>

          <StaggerGroup className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            {TESTIMONIALS.map((item) => (
              <StaggerItem key={item.author}>
                <figure className="flex h-full flex-col justify-between rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-5 shadow-(--shadow-sm)">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={item.audience === "Paciente" ? "teal" : "blueSoft"}
                        className="text-[10px] font-semibold"
                      >
                        {item.audience}
                      </Badge>
                      <div
                        className="inline-flex items-center gap-0.5"
                        aria-label={`Avaliação ${item.rating} de 5 estrelas`}
                      >
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`h-3.5 w-3.5 ${star <= item.rating ? "fill-amber-400 text-amber-500" : "text-[#CBD5E1]"}`}
                          />
                        ))}
                        <span className="ml-1 text-[11px] font-semibold text-[#0F1D3A] tabular-nums">{item.rating},0</span>
                      </div>
                    </div>
                    <blockquote className="text-sm leading-relaxed text-[#0F1D3A]/85">&ldquo;{item.quote}&rdquo;</blockquote>
                  </div>
                  <figcaption className="mt-4 flex items-center gap-3 border-t border-[#DFE6F2] pt-3.5">
                    <Image
                      src={item.avatar}
                      alt={`Foto de perfil de ${item.author}`}
                      width={40}
                      height={40}
                      className="h-10 w-10 shrink-0 rounded-full border border-[#DFE6F2] object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#0F1D3A]">{item.author}</p>
                      <p className="truncate text-[11px] text-[#51607A]">{item.role}</p>
                    </div>
                  </figcaption>
                </figure>
              </StaggerItem>
            ))}
          </StaggerGroup>

          <StaggerGroup className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {TRUST_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              const iconBoxClass =
                pillar.tone === "teal"
                  ? "bg-[#ECFDFB] text-[#0F766E] border border-[#99F6E4]/80"
                  : pillar.tone === "blue"
                    ? "bg-[#EBF3FF] text-[#005EFF] border border-[#005EFF]/15"
                    : "bg-[#EBF0F8] text-[#001B5E] border border-[#DFE6F2]";

              return (
                <StaggerItem key={pillar.title}>
                  <div className="flex h-full flex-col rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/60 p-5 shadow-(--shadow-sm)">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-[10px] ${iconBoxClass}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-[#51607A]">{pillar.eyebrow}</p>
                    <h3 className="mt-1 text-base font-semibold tracking-[-0.015em] text-[#0F1D3A]">{pillar.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#51607A]">{pillar.description}</p>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </section>

      {/* Pricing Section — shown only to public visitors and psychologists */}
      {!isLoggedInPatient && (
        <section
          id="planos"
          className="scroll-mt-16 bg-[#F5F8FD] py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <FadeInView className="mx-auto mb-12 max-w-2xl text-center">
              <Badge
                variant="teal"
                className="mb-3 px-3 py-1 text-xs font-semibold"
              >
                <Check className="h-3 w-3" />
                Para pacientes, o Psiquia é 100% gratuito
              </Badge>
              <h2 className="text-3xl font-bold tracking-tight text-[#001B5E]">Planos transparentes para psicólogos</h2>
              <p className="mt-3 text-sm leading-relaxed text-[#51607A] sm:text-base">
                Comece gratuitamente com até 25 agendamentos ou libere agenda ilimitada, prontuário criptografado, Copiloto IA e automações no
                Psiquia Pro e Ultra.
              </p>
            </FadeInView>

            <PricingSection
              mode="landing"
              isAuthenticated={isAuthenticated}
              founderEligible={founderOffer?.userEligible}
              founderOfferRemaining={founderOffer?.slotsRemaining}
            />
          </div>
        </section>
      )}

      {/* FAQ Section */}
      <section
        id="faq"
        className="scroll-mt-16 bg-[#FFFFFF] py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <FadeInView className="mx-auto mb-10 max-w-2xl text-center">
            <Badge
              variant="secondary"
              className="mb-3 px-3 py-1 text-xs font-semibold"
            >
              Perguntas Frequentes
            </Badge>
            <h2 className="text-3xl font-bold tracking-tight text-[#001B5E]">Dúvidas comuns sobre o Psiquia</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#51607A] sm:text-base">
              Tudo sobre verificação de CRP, planos, prontuário criptografado, Vitrine e atendimento para pacientes.
            </p>
          </FadeInView>

          <FaqSection />

          <div className="mt-8 text-center">
            <Link
              href="/faq"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#005EFF] transition-colors hover:text-[#004AD4]"
            >
              Abrir página completa de Perguntas Frequentes
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Integrated Deep Navy Contrast Final CTA Section */}
      <section
        id="como-funciona"
        className="scroll-mt-16 relative overflow-hidden bg-[#07163B] py-20 text-[#FFFFFF]"
      >
        <AnimatedMeshBackground variant="dark" />

        <FadeInView className="relative mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFFFFF]/15 bg-[#FFFFFF]/10 px-3 py-1 text-xs font-medium text-[#DBEAFE]">
            <Sparkles className="h-3 w-3 text-[#2DD4BF]" />
            Comece em menos de 1 minuto
          </span>

          <h2 className="mt-5 text-3xl font-bold tracking-[-0.03em] text-[#FFFFFF] sm:text-4xl">
            Cuidar da mente fica mais simples quando o caminho é claro.
          </h2>

          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[#BFCEE8] sm:text-base">
            Seja para encontrar um psicólogo de confiança ou para organizar seu consultório com leveza, o Psiquia acompanha você em cada passo.
          </p>

          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button
              asChild
              variant="teal"
              size="lg"
              className="px-7"
            >
              <Link href="/psicologos">
                <Search className="h-4 w-4" />
                Encontrar um psicólogo
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              className="px-7"
            >
              <Link href={isAuthenticated ? "/painel" : "/entrar?modo=cadastro"}>
                {isAuthenticated ? "Ir para minha agenda" : "Sou psicólogo(a) — Começar grátis"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </FadeInView>
      </section>

      {/* Footer */}
      <LegalFooter />
    </div>
  );
}
