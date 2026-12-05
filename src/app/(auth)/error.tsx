"use client";

import * as React from "react";
import { FriendlyErrorState } from "@/components/ui/friendly-error-state";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";

export default function AuthErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[Marcaí] Erro de autenticação:", error);
  }, [error]);

  return (
    <FriendlyErrorState
      showLogo={false}
      title="Não foi possível concluir o acesso"
      description={getFriendlyErrorMessage(
        error,
        "Aconteceu um imprevisto ao carregar a tela de acesso. Tente novamente em alguns instantes."
      )}
      onRetry={() => reset()}
      homeHref="/auth?mode=signin"
      homeLabel="Voltar para o login"
    />
  );
}
