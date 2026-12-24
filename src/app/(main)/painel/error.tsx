"use client";

import * as React from "react";
import { FriendlyErrorState } from "@/components/ui/friendly-error-state";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => {
    console.error("[Psiquia] Erro no painel:", { name: error.name, digest: error.digest });
  }, [error]);

  return (
    <FriendlyErrorState
      showLogo={false}
      title="Não conseguimos abrir sua agenda agora"
      description={getFriendlyErrorMessage(error, "Ocorreu um problema temporário ao buscar seus agendamentos. Tente novamente em alguns segundos.")}
      onRetry={() => reset()}
      retryLabel="Recarregar agenda"
      homeHref="/"
      homeLabel="Voltar ao início"
    />
  );
}
