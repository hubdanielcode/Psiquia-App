import { auth } from "@/auth";
import { Header } from "@/components/layout/header";
import { AssistantDrawerProvider } from "@/components/layout/assistant-context";

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  return (
    <AssistantDrawerProvider>
      <div className="flex min-h-screen flex-col bg-[#FFFFFF] text-[#282828]">
        <Header user={session?.user} />
        <main className="flex-1">{children}</main>
      </div>
    </AssistantDrawerProvider>
  );
}
