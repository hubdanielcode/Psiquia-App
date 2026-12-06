import Link from "next/link";
import { ArrowRight, BellRing, CalendarClock, CheckCircle2, CreditCard, ShieldCheck, Sparkles } from "lucide-react";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BrandLogo } from "@/components/layout/brand-logo";
import { PricingSection } from "@/components/billing/pricing-section";

export default async function LandingPage() {
  const session = await auth();
  const isAuthenticated = Boolean(session?.user);
  return (
    <div className="flex flex-col bg-[#FFFFFF] text-[#282828]">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#E5E5E5]">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 right-0 h-105 w-105 rounded-full bg-[#7A00AA]/6 blur-3xl"
        />
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6 space-y-6">
            <Badge
              variant="purpleSoft"
              className="px-3 py-1 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Agenda Semanal + Assistente Virtual em UTC-3
            </Badge>

            <h1 className="text-4xl font-extrabold tracking-tight text-[#282828] sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1]">
              Sua agenda clínica <span className="text-[#7A00AA]">organizada</span>, sem esquecer sessões nem cobranças.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#282828]/70 sm:text-lg">
              O <strong className="font-semibold text-[#282828]">Marcaí</strong> reúne seus atendimentos das 08:00h às 20:00h em uma grade limpa e
              moderna, com um assistente virtual que avisa o horário de cada sessão e lembra você de cobrar os pagamentos pendentes.
            </p>

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
              <Button
                asChild
                size="lg"
                className="rounded-xl px-7"
              >
                <Link href="/auth?mode=signup">
                  Criar conta gratuita
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="rounded-xl px-7"
              >
                <Link href="/auth?mode=signin">Já tenho conta</Link>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 text-xs font-medium text-[#282828]/65">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#7A00AA]" />
                Horário oficial de Brasília (UTC-3)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#7A00AA]" />
                Login com Google ou E-mail
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#7A00AA]" />
                Dados salvos com segurança
              </span>
            </div>
          </div>

          {/* Interactive-style Visual Preview Card */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-5 shadow-[0_18px_50px_rgba(40,40,40,0.08)] sm:p-6">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#7A00AA]">Prévia do Painel</p>
                  <h2 className="text-base font-bold text-[#282828]">Grade Semanal • 08:00h – 20:00h</h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#7A00AA] px-3 py-1 text-xs font-semibold text-[#FFFFFF]">
                  <Sparkles className="h-3.5 w-3.5" />2 lembretes
                </span>
              </div>

              {/* Mini schedule rows */}
              <div className="mt-4 space-y-2.5">
                {[
                  {
                    hour: "09:00h",
                    day: "Segunda",
                    name: "Marina Albuquerque",
                    paid: true,
                  },
                  {
                    hour: "11:00h",
                    day: "Terça",
                    name: "Rafael Mendes",
                    paid: false,
                  },
                  {
                    hour: "15:00h",
                    day: "Quarta",
                    name: "Beatriz Nogueira",
                    paid: true,
                  },
                ].map((slot) => (
                  <div
                    key={slot.name}
                    className="flex items-center justify-between rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3.5 py-2.5 transition-colors hover:border-[#7A00AA]/40"
                  >
                    <div className="flex items-center gap-3">
                      <span className="rounded-lg bg-[#E5E5E5]/60 px-2.5 py-1 text-xs font-bold tabular-nums text-[#282828]">{slot.hour}</span>
                      <div>
                        <p className="text-sm font-semibold text-[#282828]">{slot.name}</p>
                        <p className="text-xs text-[#282828]/55">{slot.day}</p>
                      </div>
                    </div>
                    <Badge variant={slot.paid ? "purpleSoft" : "secondary"}>{slot.paid ? "Pago" : "Cobrar"}</Badge>
                  </div>
                ))}
              </div>

              {/* Virtual Assistant Preview Pill */}

              <div className="mt-5 rounded-xl border border-[#7A00AA]/25 bg-[#7A00AA]/5 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#7A00AA] text-[#FFFFFF]">
                    <BellRing className="h-4 w-4" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#7A00AA]">Assistente Marcaí</p>
                    <p className="text-sm leading-snug text-[#282828]">
                      Você tem sessão com <strong>Rafael Mendes</strong> às <strong>11:00h</strong>. Lembre-se também de confirmar o pagamento da
                      consulta.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section
        id="recursos"
        className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-[#7A00AA]">Simples, direto e confiável</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#282828]">Tudo o que você precisa para controlar sua semana</h2>
          <p className="mt-3 text-base text-[#282828]/65">Sem telas poluídas ou configurações intermináveis. Foco total no seu atendimento.</p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 transition-all hover:border-[#7A00AA]/40 hover:shadow-sm">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7A00AA]/10 text-[#7A00AA]">
              <CalendarClock className="h-5 w-5" />
            </div>
            <h3 className="mt-5 text-lg font-bold text-[#282828]">Grade Semanal 08:00h às 20:00h</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#282828]/65">
              Visualize todos os dias da semana com intervalos de 1 hora em UTC-3. Clique em qualquer horário livre para agendar ou reagendar em
              segundos.
            </p>
          </div>

          <div
            id="assistente"
            className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 transition-all hover:border-[#7A00AA]/40 hover:shadow-sm"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7A00AA]/10 text-[#7A00AA]">
              <CreditCard className="h-5 w-5" />
            </div>
            <h3 className="mt-5 text-lg font-bold text-[#282828]">Assistente de Sessões e Cobrança</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#282828]/65">
              Receba alertas das próximas sessões com horário exato e lembretes automáticos para cobrar pagamentos em aberto com um clique.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 transition-all hover:border-[#7A00AA]/40 hover:shadow-sm">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7A00AA]/10 text-[#7A00AA]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="mt-5 text-lg font-bold text-[#282828]">Acesso Seguro e Persistente</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#282828]/65">
              Entre com Google ou e-mail e senha, recupere seu acesso facilmente e tenha seus dados sincronizados em banco PostgreSQL.
            </p>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section
        id="planos"
        className="border-t border-[#E5E5E5] bg-[#FFFFFF] py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-[#7A00AA]">Planos transparentes via Stripe</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#282828]">Comece grátis, evolua quando precisar</h2>
            <p className="mt-3 text-base text-[#282828]/65">
              Use gratuitamente com até 25 agendamentos ou desbloqueie agendamentos ilimitados e o Assistente Virtual com o Marcaí Pro.
            </p>
          </div>

          <PricingSection
            mode="landing"
            isAuthenticated={isAuthenticated}
          />
        </div>
      </section>

      {/* How it works / CTA */}
      <section
        id="como-funciona"
        className="border-t border-[#E5E5E5] bg-[#E5E5E5]/30 py-16"
      >
        <div className="mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-[#282828] px-6 py-12 text-[#FFFFFF] sm:px-12">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Pronto para organizar seus atendimentos?</h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-[#FFFFFF]/75 sm:text-base">
              Crie sua conta agora mesmo e comece a agendar pacientes na sua grade semanal inteligente.
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Button
                asChild
                size="lg"
                className="rounded-xl px-8"
              >
                <Link href="/auth?mode=signup">
                  Começar agora
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="rounded-xl border-[#FFFFFF]/25 bg-transparent px-8 text-[#FFFFFF] hover:bg-[#FFFFFF]/10 hover:text-[#FFFFFF]"
              >
                <Link href="/auth?mode=signin">Entrar na conta</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E5E5E5] bg-[#FFFFFF] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <BrandLogo size="sm" />
          <p className="text-xs text-[#282828]/55">© {new Date().getFullYear()} Marcaí. Agenda inteligente em horário UTC-3.</p>
        </div>
      </footer>
    </div>
  );
}
