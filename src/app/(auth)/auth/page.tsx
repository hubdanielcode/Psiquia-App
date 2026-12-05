import { isGoogleAuthConfigured } from "@/auth";
import { AuthForm } from "@/components/auth/auth-form";

interface AuthPageProps {
  searchParams: Promise<{ mode?: string }>;
}

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const params = await searchParams;
  const initialMode = params.mode === "signup" ? "signup" : "signin";
  const googleEnabled = isGoogleAuthConfigured();

  return <AuthForm initialMode={initialMode} googleEnabled={googleEnabled} />;
}
