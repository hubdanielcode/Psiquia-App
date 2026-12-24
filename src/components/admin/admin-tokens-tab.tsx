"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { Activity, Coins, Cpu, Sparkles } from "lucide-react";
import { AnalyticsKpiCard } from "@/components/analytics/analytics-charts";
import { formatBrlFromMicros, formatCompactTokens, formatUsdFromMicros } from "@/modules/assistant/domain/ai-pricing";
import type { AnalyticsRange, PlatformAnalyticsResult } from "@/modules/admin/application/analytics";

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

interface AdminTokensTabProps {
  analytics: PlatformAnalyticsResult;
  range: AnalyticsRange;
  usdToBrlRate: number;
}

export function AdminTokensTab({ analytics, range, usdToBrlRate }: AdminTokensTabProps) {
  const { kpis } = analytics;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AnalyticsKpiCard
          label={`Total de Tokens (${range})`}
          value={formatCompactTokens(kpis.totalTokens)}
          subtitle={`In: ${formatCompactTokens(kpis.totalInputTokens)} • Out: ${formatCompactTokens(kpis.totalOutputTokens)} • Think: ${formatCompactTokens(kpis.totalThoughtTokens)}`}
          icon={<Cpu className="h-5 w-5" />}
          tone="purple"
        />
        <AnalyticsKpiCard
          label={`Custo Total Gemini (${range})`}
          value={formatBrlFromMicros(kpis.totalAiCostUsdMicros, usdToBrlRate)}
          subtitle={`${formatUsdFromMicros(kpis.totalAiCostUsdMicros)} (USD ${usdToBrlRate.toFixed(2)})`}
          icon={<Coins className="h-5 w-5" />}
          tone="amber"
        />
        <AnalyticsKpiCard
          label="Custo Médio por Chamada"
          value={formatBrlFromMicros(kpis.avgCostPerRequestUsdMicros, usdToBrlRate)}
          subtitle={`${formatUsdFromMicros(kpis.avgCostPerRequestUsdMicros)} • ${kpis.totalAiRequests} chamadas`}
          icon={<Sparkles className="h-5 w-5" />}
          tone="teal"
        />
        <AnalyticsKpiCard
          label="Saúde & Latência Gemini"
          value={`${kpis.avgLatencyMs > 0 ? `${(kpis.avgLatencyMs / 1000).toFixed(2)}s` : "—"}`}
          subtitle={`Sucesso: ${kpis.successfulAiRequests} • Falhas: ${kpis.failedAiRequests}`}
          icon={<Activity className="h-5 w-5" />}
          tone={kpis.failedAiRequests > 0 ? "amber" : "teal"}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AnalyticsBarChart
          title={`Consumo de Tokens ao Longo do Tempo (${range})`}
          description="Tokens de entrada (Input), saída (Output) e raciocínio (Thinking) agrupados em UTC-3."
          data={analytics.tokenUsageSeries as unknown as Array<Record<string, unknown>>}
          xKey="label"
          stacked
          valueFormat="tokens"
          series={[
            { dataKey: "inputTokens", label: "Input", color: "#005EFF" },
            { dataKey: "outputTokens", label: "Output", color: "#0D9488" },
            { dataKey: "thoughtTokens", label: "Thinking", color: "#F59E0B" },
          ]}
          emptyMessage="Nenhuma chamada Gemini registrada neste período ainda."
        />
        <AnalyticsAreaChart
          title={`Custo Diário/Mensal de Tokens em R$ (${range})`}
          description="Evolução do custo estimado da API do Gemini em reais."
          data={analytics.tokenUsageSeries as unknown as Array<Record<string, unknown>>}
          xKey="label"
          valueFormat="brl"
          series={[{ dataKey: "costBRL", label: "Custo IA (R$)", color: "#005EFF" }]}
          emptyMessage="Nenhum custo de IA registrado neste período ainda."
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AnalyticsDonutChart
          title="Custo por Modelo Gemini (R$)"
          description="Quanto cada modelo (primário e failovers) representa no custo total."
          data={analytics.costByModel}
          valueFormat="brl"
          emptyMessage="Aguardando chamadas registradas por modelo."
        />
        <AnalyticsDonutChart
          title="Consumo de Tokens por Funcionalidade"
          description="Comparativo de tokens entre Copiloto IA e Pré-análise de CRP."
          data={analytics.usageByFeature}
          valueFormat="tokens"
          emptyMessage="Aguardando chamadas registradas por recurso."
        />
      </div>
    </div>
  );
}
