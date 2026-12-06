import Link from "next/link";
import { ArrowRight, CalendarClock, Check, CreditCard, FileText, ShieldCheck, Sparkles, Users } from "lucide-react";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LegalFooter } from "@/components/layout/legal-footer";
import { PricingSection } from "@/components/billing/pricing-section";
import { CalendarMockup } from "@/components/landing/calendar-mockup";
import { AnimatedMeshBackground, FadeInView, StaggerGroup, StaggerItem } from "@/components/motion/motion-primitives";

const SOCIAL_PROOF_METRICS = [
  { value: "12.400+", label: "Sessões organizadas por mês" },
  { value: "98%", label: "Redução de esquecimentos de cobrança" },
  { value: "UTC-3", label: "Precisão no horário oficial de Brasília" },
] as const;

const PLACEHOLDER_TESTIMONIALS = [
  {
    quote: "Finalmente saí das planilhas soltas. Em poucos minutos sei quem confirmou a sessão e quem ainda está com pagamento pendente.",
    author: "Dra. Mariana C.",
    role: "Psicóloga Clínica · São Paulo",
  },
  {
    quote: "A grade semanal é calma e direta. Consigo reagendar pacientes e acompanhar o consultório sem me perder em menus confusos.",
    author: "Dr. Thiago R.",
    role: "Fisioterapeuta · Belo Horizonte",
  },
  {
    quote: "O assistente de cobranças e a garantia de organização por paciente trouxeram outra tranquilidade para minha rotina semanal.",
    author: "Dra. Juliana F.",
    role: "Terapeuta Integrativa · Curitiba",
  },
] as const;

const FEATURES = [
  {
    id: "grade",
    icon: CalendarClock,
    tone: "neutral" as const,
    title: "Grade Semanal Inteligente",
    description: "Horários configuráveis em UTC-3, destaque para o dia atual e bloqueio rápido de intervalos ou feriados.",
  },
  {
    id: "assistente",
    icon: Sparkles,
    tone: "purple" as const,
    title: "Assistente Virtual com IA (Pro)",
    description: "Lembretes de sessões, cobranças no WhatsApp em 1 clique e copiloto Gemini para agendar ou remarcar.",
  },
  {
    id: "financeiro",
    icon: CreditCard,
    tone: "teal" as const,
    title: "Controle de Pagamentos Claro",
    description: "Veja em segundos o que já foi pago e o que está pendente, com acompanhamento mensal em reais.",
  },
  {
    id: "pacientes",
    icon: Users,
    tone: "neutral" as const,
    title: "Cadastro e Histórico de Pacientes",
    description: "Centralize contatos, pacotes de sessões e anotações administrativas de cada paciente com segurança.",
  },
  {
    id: "recibos",
    icon: FileText,
    tone: "teal" as const,
    title: "Recibos e Link Público",
    description: "Emita recibos organizados para o Receita Saúde e compartilhe seu link de agendamento quando desejar.",
  },
  {
    id: "seguranca",
    icon: ShieldCheck,
    tone: "neutral" as const,
    title: "Privacidade e LGPD por Padrão",
    description: "Banco PostgreSQL isolado com Row-Level Security, criptografia em trânsito e login seguro com Google ou e-mail.",
  },
] as const;

export default async function LandingPage() {
  const session = await auth();
  const isAuthenticated = Boolean(session?.user);

  return (
    <div className="flex flex-col bg-[#F6F5FA] text-[#1E1B29]">
      {/* Hero Section with Discreet Blurred Mesh Gradient */}
      <section className="relative overflow-hidden border-b border-[#E4E2EE]">
        <AnimatedMeshBackground variant="light" />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-12 lg:px-8">
          <FadeInView className="space-y-6 lg:col-span-6">
            <Badge
              variant="teal"
              className="px-3 py-1 text-xs"
            >
              <Check className="h-3 w-3" />
              Feito para psicólogos, terapeutas e clínicas
            </Badge>

            <h1 className="text-4xl font-bold tracking-[-0.03em] text-[#1E1B29] sm:text-5xl lg:leading-[1.08]">
              Sua agenda clínica com <span className="text-[#7A00AA]">clareza e calma</span>, do agendamento ao pagamento.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#5B566E] sm:text-lg">
              O Marcaí organiza seus atendimentos semanais em horário oficial de Brasília (UTC-3), protege os registros dos seus pacientes e lembra
              você de cada sessão e cobrança pendente.
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
              <Button
                asChild
                size="lg"
              >
                <Link href={isAuthenticated ? "/dashboard" : "/auth?mode=signup"}>
                  {isAuthenticated ? "Abrir minha agenda" : "Criar conta gratuita"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
              >
                <Link href={isAuthenticated ? "/billing" : "/auth?mode=signin"}>{isAuthenticated ? "Ver planos" : "Já tenho conta"}</Link>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 ">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                Grátis até 25 agendamentos
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                Login com Google ou e-mail
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                Garantia de 7 dias (CDC)
              </span>
            </div>
          </FadeInView>

          {/* Stylized Real Product Calendar Mockup */}
          <div className="lg:col-span-6">
            <CalendarMockup />
          </div>
        </div>
      </section>

      {/* Social Proof Strip (Explicitly marked as illustrative placeholders) */}
      <section className="border-b border-[#E4E2EE] bg-[#FFFFFF] py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B566E]">Confiança na rotina clínica</p>
            <span className="rounded-full border border-[#E4E2EE] bg-[#F6F5FA] px-2.5 py-0.5 text-[11px] font-medium text-[#5B566E]">
              Dados e depoimentos ilustrativos (placeholder)
            </span>
          </div>

          <StaggerGroup className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {SOCIAL_PROOF_METRICS.map((metric) => (
              <StaggerItem key={metric.label}>
                <div className="rounded-2xl border border-[#E4E2EE] bg-[#F6F5FA]/65 px-5 py-4">
                  <p className="text-2xl font-bold tracking-[-0.02em] tabular-nums text-[#1E1B29]">{metric.value}</p>
                  <p className="mt-0.5 text-xs text-[#5B566E]">{metric.label}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>

          <StaggerGroup className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            {PLACEHOLDER_TESTIMONIALS.map((item) => (
              <StaggerItem key={item.author}>
                <figure className="flex h-full flex-col justify-between rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-5 shadow-var(--shadow-sm)">
                  <blockquote className="text-sm leading-relaxed text-[#1E1B29]/85">&ldquo;{item.quote}&rdquo;</blockquote>
                  <figcaption className="mt-4 border-t border-[#E4E2EE] pt-3">
                    <p className="text-xs font-semibold text-[#1E1B29]">{item.author}</p>
                    <p className="text-[11px] text-[#5B566E]">{item.role}</p>
                  </figcaption>
                </figure>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </section>

      {/* Features Section */}
      <section
        id="recursos"
        className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
      >
        <FadeInView className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">Projetado para o dia a dia</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#1E1B29]">Tudo o que sua prática precisa, sem excessos</h2>
          <p className="mt-3 text-sm leading-relaxed text-[#5B566E] sm:text-base">
            Ferramentas essenciais reunidas em uma interface silenciosa, rápida e confiável.
          </p>
        </FadeInView>

        <StaggerGroup className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            const iconBoxClass =
              feature.tone === "teal"
                ? "bg-[#ECFDFB] text-[#0F766E] border border-[#99F6E4]/80"
                : feature.tone === "purple"
                  ? "bg-[#F3E8FA] text-[#7A00AA] border border-[#7A00AA]/15"
                  : "bg-[#EEEDF5] text-[#1E1B29] border border-[#E4E2EE]";

            return (
              <StaggerItem key={feature.id}>
                <div
                  id={feature.id === "assistente" ? "assistente" : undefined}
                  className="h-full rounded-2xl border border-[#E4E2EE] bg-[#FFFFFF] p-6 shadow-var(--shadow-sm)transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#CFCBDD] hover:shadow-[var(--shadow-md)"
                >
                  <div className={`flex h-10 w-10 items-center justify-center rounded-[10px] ${iconBoxClass}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-5 text-base font-semibold tracking-[-0.015em] text-[#1E1B29]">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#5B566E]">{feature.description}</p>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerGroup>
      </section>

      {/* Pricing Section */}
      <section
        id="planos"
        className="border-t border-[#E4E2EE] bg-[#FFFFFF] py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <FadeInView className="mx-auto mb-12 max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B566E]">Planos transparentes via Stripe</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#1E1B29]">Comece grátis, evolua quando precisar</h2>
            <p className="mt-3 text-sm leading-relaxed text-[#5B566E] sm:text-base">
              Use gratuitamente com até 25 agendamentos ou libere agenda ilimitada e Assistente Virtual com o Marcaí Pro.
            </p>
          </FadeInView>

          <PricingSection
            mode="landing"
            isAuthenticated={isAuthenticated}
          />
        </div>
      </section>

      {/* Integrated Dark Contrast Final CTA Section (#14101F + Soft Mesh Gradient) */}
      <section
        id="como-funciona"
        className="relative overflow-hidden bg-[#14101F] py-20 text-[#FFFFFF]"
      >
        <AnimatedMeshBackground variant="dark" />

        <FadeInView className="relative mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFFFFF]/15 bg-[#FFFFFF]/10 px-3 py-1 text-xs font-medium text-[#E9D8FD]">
            <Sparkles className="h-3 w-3 text-[#2DD4BF]" />
            Comece em menos de 1 minuto
          </span>

          <h2 className="mt-5 text-3xl font-bold tracking-[-0.03em] text-[#FFFFFF] sm:text-4xl">Pronto para organizar seus atendimentos?</h2>

          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[#C7C3D6] sm:text-base">
            Crie sua conta gratuita agora mesmo, configure seus horários em UTC-3 e tenha uma rotina clínica mais tranquila e previsível.
          </p>

          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button
              asChild
              size="lg"
              className="px-7"
            >
              <Link href={isAuthenticated ? "/dashboard" : "/auth?mode=signup"}>
                {isAuthenticated ? "Ir para minha agenda" : "Começar agora"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="border-[#FFFFFF]/20 bg-[#FFFFFF]/8 px-7 text-[#FFFFFF] shadow-none hover:border-[#FFFFFF]/35 hover:bg-[#FFFFFF]/14 hover:text-[#FFFFFF]"
            >
              <Link href={isAuthenticated ? "/billing" : "/auth?mode=signin"}>{isAuthenticated ? "Gerenciar plano" : "Entrar na conta"}</Link>
            </Button>
          </div>
        </FadeInView>
      </section>

      {/* Footer */}
      <LegalFooter />
    </div>
  );
}
