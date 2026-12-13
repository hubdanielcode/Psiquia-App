import { RecoverPasswordForm } from "@/components/auth/recover-password-form";

interface RecoverPasswordPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function RecoverPasswordPage({
  searchParams,
}: RecoverPasswordPageProps) {
  const params = await searchParams;
  return <RecoverPasswordForm token={params.token} />;
}
