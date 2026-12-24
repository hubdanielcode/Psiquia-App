import { isGoogleAuthConfigured } from "@/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { getAuthErrorMessage, normalizeSafeNextPath } from "@/modules/authentication/application/auth-utils";

interface AuthPageProps {
  searchParams: Promise<{ modo?: string; mode?: string; error?: string; proximo?: string; next?: string }>;
}

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const params = await searchParams;
  const rawMode = (params.modo ?? params.mode ?? "").toLowerCase();
  const initialMode = rawMode === "cadastro" || rawMode === "signup" ? "signup" : "signin";
  const googleEnabled = isGoogleAuthConfigured();
  const initialError = getAuthErrorMessage(params.error);
  const nextPath = normalizeSafeNextPath(params.proximo ?? params.next, "/painel");

  return (
    <AuthForm
      initialMode={initialMode}
      googleEnabled={googleEnabled}
      initialError={initialError}
      nextPath={nextPath}
    />
  );
}
