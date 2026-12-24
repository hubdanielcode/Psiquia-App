"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ANALYTICS_RANGE_OPTIONS,
  type AnalyticsCategoryPoint,
  type AnalyticsRange,
} from "@/modules/admin/application/analytics";
import { formatCompactTokens } from "@/modules/assistant/domain/ai-pricing";

export type AnalyticsValueFormat = "number" | "brl" | "tokens";

function formatAnalyticsValue(value: number, format: AnalyticsValueFormat): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (format === "brl") {
    const decimals = safe > 0 && safe < 1 ? 4 : 2;
    return `R$ ${safe.toLocaleString("pt-BR", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  }
  if (format === "tokens") {
    return formatCompactTokens(safe);
  }
  return safe.toLocaleString("pt-BR");
}

function formatAxisTick(value: number, format: AnalyticsValueFormat): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (format === "brl") {
    if (Math.abs(safe) >= 1_000) {
      return `R$ ${(safe / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k`;
    }
    return `R$ ${safe.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`;
  }
  if (format === "tokens") {
    return formatCompactTokens(safe);
  }
  if (Math.abs(safe) >= 1_000) {
    return `${(safe / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k`;
  }
  return String(safe);
}

interface AnalyticsRangeSelectorProps {
  value: AnalyticsRange;
  onChange: (next: AnalyticsRange) => void;
}

export function AnalyticsRangeSelector({ value, onChange }: AnalyticsRangeSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Período de análise"
      className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#DFE6F2] bg-[#EBF0F8] p-1"
    >
      {ANALYTICS_RANGE_OPTIONS.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              active
                ? "bg-white text-[#005EFF] shadow-xs"
                : "text-[#51607A] hover:text-[#0F1D3A]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

type KpiTone = "neutral" | "purple" | "teal" | "amber" | "red";

const TONE_STYLES: Record<KpiTone, string> = {
  neutral: "border-[#DFE6F2] bg-[#EBF0F8] text-[#0F1D3A]",
  purple: "border-[#E9D5FF] bg-[#EBF3FF] text-[#005EFF]",
  teal: "border-[#99F6E4] bg-[#ECFDFB] text-[#0F766E]",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  red: "border-red-200 bg-red-50 text-red-700",
};

interface AnalyticsKpiCardProps {
  label: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  tone?: KpiTone;
}

export function AnalyticsKpiCard({
  label,
  value,
  subtitle,
  icon,
  tone = "neutral",
}: AnalyticsKpiCardProps) {
  return (
    <div className="flex h-full items-start justify-between gap-3 rounded-2xl border border-[#DFE6F2] bg-white p-5 shadow-xs">
      <div className="min-w-0 space-y-1">
        <p className="text-xs font-medium text-[#51607A]">{label}</p>
        <p className="truncate text-2xl font-bold tracking-[-0.02em] tabular-nums text-[#0F1D3A]">
          {value}
        </p>
        {subtitle ? (
          <p className="text-[11px] leading-snug text-[#51607A]">{subtitle}</p>
        ) : null}
      </div>
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${TONE_STYLES[tone]}`}
      >
        {icon}
      </div>
    </div>
  );
}

export interface ChartSeriesConfig {
  dataKey: string;
  label: string;
  color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{
    name?: string;
    value?: number | string;
    color?: string;
  }>;
  valueFormat: AnalyticsValueFormat;
}

function PsiquiaChartTooltip({ active, label, payload, valueFormat }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[#DFE6F2] bg-white/95 px-3 py-2.5 text-xs shadow-md backdrop-blur-sm">
      {label ? <p className="mb-1.5 font-semibold text-[#0F1D3A]">{label}</p> : null}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name ?? idx}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[#51607A]">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: entry.color ?? "#005EFF" }}
              />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-[#0F1D3A]">
              {formatAnalyticsValue(Number(entry.value ?? 0), valueFormat)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface AnalyticsAreaChartProps {
  title: string;
  description?: string;
  data: Array<Record<string, unknown>>;
  xKey: string;
  series: ChartSeriesConfig[];
  valueFormat?: AnalyticsValueFormat;
  height?: number;
  emptyMessage?: string;
}

export function AnalyticsAreaChart({
  title,
  description,
  data,
  xKey,
  series,
  valueFormat = "number",
  height = 260,
  emptyMessage = "Sem dados registrados neste período.",
}: AnalyticsAreaChartProps) {
  const idPrefix = React.useId().replace(/:/g, "");
  const hasAnyNonZero = data.some((row) =>
    series.some((s) => Number(row[s.dataKey] ?? 0) !== 0)
  );

  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-bold text-[#0F1D3A]">{title}</CardTitle>
            {description ? (
              <CardDescription className="mt-0.5 text-xs text-[#51607A]">
                {description}
              </CardDescription>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {series.map((s) => (
              <span key={s.dataKey} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#51607A]">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!hasAnyNonZero ? (
          <div
            style={{ height }}
            className="flex items-center justify-center rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/60 text-xs text-[#51607A]"
          >
            {emptyMessage}
          </div>
        ) : (
          <div style={{ width: "100%", height }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  {series.map((s) => (
                    <linearGradient
                      key={s.dataKey}
                      id={`${idPrefix}-${s.dataKey}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="5%" stopColor={s.color} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={s.color} stopOpacity={0.02} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EBF0F8" vertical={false} />
                <XAxis
                  dataKey={xKey}
                  tick={{ fontSize: 11, fill: "#51607A" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#51607A" }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tickFormatter={(val: number) => formatAxisTick(val, valueFormat)}
                />
                <Tooltip content={<PsiquiaChartTooltip valueFormat={valueFormat} />} />
                {series.map((s) => (
                  <Area
                    key={s.dataKey}
                    type="monotone"
                    dataKey={s.dataKey}
                    name={s.label}
                    stroke={s.color}
                    strokeWidth={2.2}
                    fill={`url(#${idPrefix}-${s.dataKey})`}
                    activeDot={{ r: 4 }}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface AnalyticsBarChartProps {
  title: string;
  description?: string;
  data: Array<Record<string, unknown>>;
  xKey: string;
  series: ChartSeriesConfig[];
  stacked?: boolean;
  valueFormat?: AnalyticsValueFormat;
  height?: number;
  emptyMessage?: string;
}

export function AnalyticsBarChart({
  title,
  description,
  data,
  xKey,
  series,
  stacked = false,
  valueFormat = "number",
  height = 260,
  emptyMessage = "Sem dados registrados neste período.",
}: AnalyticsBarChartProps) {
  const hasAnyNonZero = data.some((row) =>
    series.some((s) => Number(row[s.dataKey] ?? 0) !== 0)
  );

  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-bold text-[#0F1D3A]">{title}</CardTitle>
            {description ? (
              <CardDescription className="mt-0.5 text-xs text-[#51607A]">
                {description}
              </CardDescription>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {series.map((s) => (
              <span key={s.dataKey} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#51607A]">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!hasAnyNonZero ? (
          <div
            style={{ height }}
            className="flex items-center justify-center rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/60 text-xs text-[#51607A]"
          >
            {emptyMessage}
          </div>
        ) : (
          <div style={{ width: "100%", height }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EBF0F8" vertical={false} />
                <XAxis
                  dataKey={xKey}
                  tick={{ fontSize: 11, fill: "#51607A" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#51607A" }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tickFormatter={(val: number) => formatAxisTick(val, valueFormat)}
                />
                <Tooltip content={<PsiquiaChartTooltip valueFormat={valueFormat} />} />
                {series.map((s) => (
                  <Bar
                    key={s.dataKey}
                    dataKey={s.dataKey}
                    name={s.label}
                    fill={s.color}
                    stackId={stacked ? "stack" : undefined}
                    radius={stacked ? [2, 2, 0, 0] : [6, 6, 0, 0]}
                    maxBarSize={36}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface AnalyticsDonutChartProps {
  title: string;
  description?: string;
  data: AnalyticsCategoryPoint[];
  valueFormat?: AnalyticsValueFormat;
  height?: number;
  emptyMessage?: string;
}

export function AnalyticsDonutChart({
  title,
  description,
  data,
  valueFormat = "number",
  height = 220,
  emptyMessage = "Sem registros disponíveis.",
}: AnalyticsDonutChartProps) {
  const total = data.reduce((sum, item) => sum + item.value, 0);

  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-bold text-[#0F1D3A]">{title}</CardTitle>
        {description ? (
          <CardDescription className="text-xs text-[#51607A]">{description}</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent>
        {total <= 0 ? (
          <div
            style={{ height }}
            className="flex items-center justify-center rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/60 text-xs text-[#51607A]"
          >
            {emptyMessage}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div style={{ width: "100%", height }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="label"
                    innerRadius="58%"
                    outerRadius="85%"
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {data.map((entry) => (
                      <Cell key={entry.key} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<PsiquiaChartTooltip valueFormat={valueFormat} />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2.5">
              {data.map((item) => {
                const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
                return (
                  <div key={item.key} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 text-[#0F1D3A]">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[#51607A]">
                      <strong className="font-semibold text-[#0F1D3A]">
                        {formatAnalyticsValue(item.value, valueFormat)}
                      </strong>{" "}
                      ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
