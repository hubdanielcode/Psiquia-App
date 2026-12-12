import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getProfileForCurrentUser } from "@/actions/profile";
import { ProfileHubClient } from "@/components/profile/profile-hub-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Meu Perfil | psiquia",
  description: "Gerencie sua foto profissional, dados da conta e configurações do seu consultório no psiquia.",
};

export default async function ProfilePage() {
  const data = await getProfileForCurrentUser();
  if (!data) {
    redirect("/auth?mode=signin");
  }

  return <ProfileHubClient initialData={data} />;
}
