"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { AlertTriangle, CheckCircle2, Coins, Cpu, Percent, ShieldCheck, Sparkles, TrendingUp, Users, Wallet } from "lucide-react";
import { AnalyticsKpiCard } from "@/components/analytics/analytics-charts";
import { formatBrlFromMicros, formatCompactTokens, formatUsdFromMicros } from "@/modules/assistant/domain/ai-pricing";
import type { AnalyticsRange, PlatformAnalyticsResult } from "@/modules/admin/application/analytics";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";

const AnalyticsAreaChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.AnalyticsAreaChart),
  { ssr: false },
);
const AnalyticsBarChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.AnalyticsBarChart),
  { ssr: false },
);
const AnalyticsDonutChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.AnalyticsDonutChart),
  { ssr: false },
);

interface AdminOverviewTabProps {
  analytics: PlatformAnalyticsResult;
  range: AnalyticsRange;
  usdToBrlRate: number;
  pendingCrpCount: number;
  onSwitchTab: (tab: string) => void;
}

export function AdminOverviewTab({
  analytics,
  range,
  usdToBrlRate,
  pendingCrpCount,
  onSwitchTab,
}: AdminOverviewTabProps) {
  const { kpis } = analytics;

  return (
    <div className="space-y-6">
      {(pendingCrpCount > 0 || kpis.whatsappFailedCount > 0) && (
        <div className="flex flex-wrap items-center gap-3">
          {pendingCrpCount > 0 && (
            <button
              type="button"
              onClick={() => onSwitchTab("crp")}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#E9D5FF] bg-[#EBF3FF] px-3.5 py-2 text-xs font-semibold text-[#005EFF] transition-colors hover:bg-[#ebd7f8]"
            >
              <ShieldCheck className="h-4 w-4" />
              {pendingCrpCount} solicitação(ões) de CRP aguardando revisão
            </button>
          )}
          {kpis.whatsappFailedCount > 0 && (
            <button
              type="button"
              onClick={() => onSwitchTab("ops")}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
            >
              <AlertTriangle className="h-4 w-4" />
              {kpis.whatsappFailedCount} falha(s) de envio no WhatsApp (30d)
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AnalyticsKpiCard
          label="MRR Estimado (Pagos)"
          value={formatBRL(kpis.estimatedMrrCents)}
          subtitle={`ARR: ${formatBRL(kpis.estimatedArrCents)} • ${kpis.paidSubscribers} pagos (${kpis.paidProUsers} Pro, ${kpis.paidUltraUsers} Ultra • ${kpis.conversionRatePercent}%)${kpis.compedSubscribers > 0 ? ` + ${kpis.compedSubscribers} cortesia` : ""}`}
          icon={<Wallet className="h-5 w-5" />}
          tone="teal"
        />
        <AnalyticsKpiCard
          label="Comissões Marketplace (15%–20%)"
          value={formatBRL(kpis.paidCommissionsCents)}
          subtitle={`Pendentes: ${formatBRL(kpis.pendingCommissionsCents)} • ${kpis.totalLeads} leads`}
          icon={<Coins className="h-5 w-5" />}
          tone="purple"
        />
        <AnalyticsKpiCard
          label={`Custo de Tokens IA (${range})`}
          value={formatBrlFromMicros(kpis.totalAiCostUsdMicros, usdToBrlRate)}
          subtitle={`${formatUsdFromMicros(kpis.totalAiCostUsdMicros)} • ${formatCompactTokens(kpis.totalTokens)} tokens`}
          icon={<Cpu className="h-5 w-5" />}
          tone={kpis.aiCostToRevenuePercent > 15 ? "red" : "amber"}
        />
        <AnalyticsKpiCard
          label={`Margem Líquida Estimada (${range})`}
          value={formatBRL(kpis.estimatedNetMarginCents)}
          subtitle={`IA consome ${kpis.aiCostToRevenuePercent}% da receita • Margem ${kpis.estimatedNetMarginPercent}%`}
          icon={<TrendingUp className="h-5 w-5" />}
          tone={kpis.estimatedNetMarginCents >= 0 ? "teal" : "red"}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AnalyticsKpiCard
          label="Taxa de Conversão Token → Receita"
          value={`${kpis.aiCostToRevenuePercent}%`}
          subtitle="Percentual da receita do período gasto em tokens Gemini"
          icon={<Percent className="h-5 w-5" />}
          tone={kpis.aiCostToRevenuePercent <= 10 ? "teal" : "amber"}
        />
        <AnalyticsKpiCard
          label="Custo IA por Usuário Ultra"
          value={formatBRL(kpis.costPerUltraUserBrlCents)}
          subtitle={`Média no período (${kpis.ultraUsers} Ultra ativos • ${kpis.proUsers} Pro)`}
          icon={<Sparkles className="h-5 w-5" />}
          tone="purple"
        />
        <AnalyticsKpiCard
          label="Total de Usuários"
          value={kpis.totalUsers.toLocaleString("pt-BR")}
          subtitle={`${kpis.ultraUsers} Ultra • ${kpis.proUsers} Pro • ${kpis.freeUsers} Gratuito • ${kpis.activeDirectoryProfiles} na Vitrine`}
          icon={<Users className="h-5 w-5" />}
          tone="neutral"
        />
        <AnalyticsKpiCard
          label="Agendamentos na Plataforma"
          value={kpis.totalAppointments.toLocaleString("pt-BR")}
          subtitle={`CRPs verificados: ${kpis.verifiedCrpCount} • Pendentes: ${kpis.pendingCrpCount}`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="neutral"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AnalyticsAreaChart
          title="Receita do App vs. Custo de IA (6 meses)"
          description="Comparativo mensal em R$ entre faturamento (MRR + comissões pagas) e gasto com tokens Gemini."
          data={analytics.revenueVsCostSeries as unknown as Array<Record<string, unknown>>}
          xKey="label"
          valueFormat="brl"
          series={[
            { dataKey: "revenueBRL", label: "Receita (R$)", color: "#0D9488" },
            { dataKey: "aiCostBRL", label: "Custo IA (R$)", color: "#C62828" },
          ]}
        />
        <AnalyticsBarChart
          title="Crescimento de Usuários & Assinantes (6 meses)"
          description="Novos cadastros por mês (UTC-3) separados entre assinantes Pro e Ultra."
          data={analytics.growthSeries as unknown as Array<Record<string, unknown>>}
          xKey="label"
          series={[
            { dataKey: "newUsers", label: "Novos Usuários", color: "#005EFF" },
            { dataKey: "proUsers", label: "Usuários Pro", color: "#0D9488" },
            { dataKey: "ultraUsers", label: "Usuários Ultra", color: "#6366F1" },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AnalyticsDonutChart
          title="Distribuição de Planos"
          description="Proporção entre Plano Gratuito, Pro (Mensal, Anual, Cortesia), Ultra (Mensal, Anual, Cortesia) e cancelados."
          data={analytics.planBreakdown}
        />
        <AnalyticsBarChart
          title="Funil de Verificação de CRP"
          description="Status atual dos cadastros profissionais para publicação na Vitrine."
          data={analytics.crpFunnel.map((item) => ({
            label: item.label,
            total: item.value,
          }))}
          xKey="label"
          series={[{ dataKey: "total", label: "Profissionais", color: "#005EFF" }]}
        />
      </div>
    </div>
  );
}
