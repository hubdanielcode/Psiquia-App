import { isGoogleAuthConfigured } from "@/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { getAuthErrorMessage } from "@/lib/auth-utils";

interface AuthPageProps {
  searchParams: Promise<{ mode?: string; error?: string }>;
}

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const params = await searchParams;
  const initialMode = params.mode === "signup" ? "signup" : "signin";
  const googleEnabled = isGoogleAuthConfigured();
  const initialError = getAuthErrorMessage(params.error);

  return (
    <AuthForm
      initialMode={initialMode}
      googleEnabled={googleEnabled}
      initialError={initialError}
    />
  );
}
