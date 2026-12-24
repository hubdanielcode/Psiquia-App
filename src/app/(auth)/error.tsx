"use client";

import * as React from "react";
import { FriendlyErrorState } from "@/components/ui/friendly-error-state";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";

export default function AuthErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => {
    console.error("[Psiquia] Erro de autenticação:", { name: error.name, digest: error.digest });
  }, [error]);

  return (
    <FriendlyErrorState
      showLogo={false}
      title="Não foi possível concluir o acesso"
      description={getFriendlyErrorMessage(error, "Aconteceu um imprevisto ao carregar a tela de acesso. Tente novamente em alguns instantes.")}
      onRetry={() => reset()}
      homeHref="/entrar?modo=entrar"
      homeLabel="Voltar para o login"
    />
  );
}
