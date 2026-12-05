"use client";

import * as React from "react";
import { FriendlyErrorState } from "@/components/ui/friendly-error-state";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[Marcaí] Erro inesperado:", error);
  }, [error]);

  return (
    <FriendlyErrorState
      title="Ops! Não foi possível carregar esta página"
      description={getFriendlyErrorMessage(
        error,
        "Aconteceu um imprevisto temporário. Você pode tentar recarregar agora ou voltar para a página inicial."
      )}
      onRetry={() => reset()}
    />
  );
}
