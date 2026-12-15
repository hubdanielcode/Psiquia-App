import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getProfileForCurrentUser } from "@/actions/profile";
import { ProfileHubClient } from "@/components/profile/profile-hub-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Meu Perfil | Psiquia",
  description: "Gerencie sua foto profissional, dados da conta e configurações do seu consultório no Psiquia.",
};

export default async function ProfilePage() {
  const data = await getProfileForCurrentUser();
  if (!data) {
    redirect("/entrar?modo=entrar&sessao=invalida");
  }

  return <ProfileHubClient initialData={data} />;
}
