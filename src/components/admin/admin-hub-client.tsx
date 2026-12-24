"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Activity, BarChart3, Cpu, RefreshCw, ShieldCheck, Users } from "lucide-react";
import type { AdminHubDataDTO, AdminLeadRowDTO, AdminUserRowDTO } from "@/actions/admin";
import { AdminCrpQueueClient } from "@/components/admin/admin-crp-queue-client";
import { AdminRefundQueueClient } from "@/components/admin/admin-refund-queue-client";
import { AdminOverviewTab } from "@/components/admin/admin-overview-tab";
import { AdminTokensTab } from "@/components/admin/admin-tokens-tab";
import { AdminUsersTab } from "@/components/admin/admin-users-tab";
import { AdminOpsTab } from "@/components/admin/admin-ops-tab";
import { AnalyticsRangeSelector } from "@/components/analytics/analytics-charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { resolveUsdToBrlRate } from "@/modules/assistant/domain/ai-pricing";
import { computePlatformAnalytics, type AnalyticsRange } from "@/modules/admin/application/analytics";

interface AdminHubClientProps {
  initialData: AdminHubDataDTO;
}

export function AdminHubClient({ initialData }: AdminHubClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState("overview");
  const [range, setRange] = React.useState<AnalyticsRange>("30d");
  const [usdRateInput, setUsdRateInput] = React.useState(initialData.defaultUsdToBrlRate.toFixed(2));
  const [users, setUsers] = React.useState<AdminUserRowDTO[]>(initialData.users);
  const [leads, setLeads] = React.useState<AdminLeadRowDTO[]>(initialData.leads);

  React.useEffect(() => {
    setUsers(initialData.users);
    setLeads(initialData.leads);
  }, [initialData]);

  const usdToBrlRate = React.useMemo(() => resolveUsdToBrlRate(usdRateInput), [usdRateInput]);

  const analytics = React.useMemo(
    () => computePlatformAnalytics(initialData.analyticsInput, range, usdToBrlRate),
    [initialData.analyticsInput, range, usdToBrlRate],
  );

  const pendingCrpCount = React.useMemo(
    () => initialData.crpQueue.filter((item) => item.crpVerificationStatus === "SUBMITTED").length,
    [initialData.crpQueue],
  );
  const pendingRefundCount = React.useMemo(
    () => (initialData.refundQueue ?? []).filter((item) => item.status === "PENDING").length,
    [initialData.refundQueue],
  );

  const [isRefreshing, startRefreshTransition] = React.useTransition();

  const handleRefresh = () => {
    startRefreshTransition(() => {
      router.refresh();
    });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Badge className="rounded-full bg-[#EBF3FF] text-[#005EFF] hover:bg-[#EBF3FF]">
            <ShieldCheck className="mr-1 h-3.5 w-3.5" />
            Administração & Analytics
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F1D3A] sm:text-3xl">Painel Admin Psiquia</h1>
          <p className="text-sm text-[#51607A]">
            Receita do app, consumo e custo de tokens Gemini, margem líquida, moderação de CRP e operação da plataforma.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded-xl border border-[#DFE6F2] bg-white px-3 py-1.5 text-xs">
            <span className="font-medium text-[#51607A]">USD → BRL:</span>
            <Input
              type="number"
              step="0.05"
              min="1"
              max="20"
              aria-label="Cotação USD para BRL"
              value={usdRateInput}
              onChange={(e) => setUsdRateInput(e.target.value)}
              className="h-7 w-18 rounded-lg border-[#DFE6F2] px-2 text-xs font-semibold tabular-nums"
            />
          </div>

          <AnalyticsRangeSelector
            value={range}
            onChange={setRange}
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] bg-white text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="space-y-6"
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-2xl border border-[#DFE6F2] bg-[#EBF0F8] p-1.5">
          <TabsTrigger
            value="overview"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Financeiro & Visão Geral
          </TabsTrigger>
          <TabsTrigger
            value="tokens"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Cpu className="h-3.5 w-3.5" />
            Tokens & Custo IA
          </TabsTrigger>
          <TabsTrigger
            value="crp"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Moderação CRP
            {pendingCrpCount > 0 ? (
              <span className="ml-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#005EFF] px-1.5 text-[10px] font-bold text-white">
                {pendingCrpCount}
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger
            value="refunds"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reembolsos
            {pendingRefundCount > 0 ? (
              <span className="ml-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-600 px-1.5 text-[10px] font-bold text-white">
                {pendingRefundCount}
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger
            value="users"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Users className="h-3.5 w-3.5" />
            Usuários ({users.length})
          </TabsTrigger>
          <TabsTrigger
            value="ops"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Activity className="h-3.5 w-3.5" />
            Comissões & Saúde
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <AdminOverviewTab
            analytics={analytics}
            range={range}
            usdToBrlRate={usdToBrlRate}
            pendingCrpCount={pendingCrpCount}
            onSwitchTab={setActiveTab}
          />
        </TabsContent>

        <TabsContent value="tokens">
          <AdminTokensTab
            analytics={analytics}
            range={range}
            usdToBrlRate={usdToBrlRate}
          />
        </TabsContent>

        <TabsContent value="crp">
          <AdminCrpQueueClient
            initialItems={initialData.crpQueue}
            embedded
          />
        </TabsContent>

        <TabsContent value="refunds">
          <AdminRefundQueueClient
            initialItems={initialData.refundQueue ?? []}
            onChanged={() => router.refresh()}
          />
        </TabsContent>

        <TabsContent value="users">
          <AdminUsersTab
            users={users}
            setUsers={setUsers}
            currentAdminId={initialData.currentAdminId}
            usdToBrlRate={usdToBrlRate}
          />
        </TabsContent>

        <TabsContent value="ops">
          <AdminOpsTab
            leads={leads}
            setLeads={setLeads}
            analytics={analytics}
            systemHealth={initialData.systemHealth}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
