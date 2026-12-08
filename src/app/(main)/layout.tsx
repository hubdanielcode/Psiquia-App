import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { Header } from "@/components/layout/header";
import { AssistantDrawerProvider } from "@/components/layout/assistant-context";

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  let headerUser = session?.user ?? null;

  if (session?.user?.id) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { name: true, email: true, image: true },
      });
      if (dbUser) {
        headerUser = {
          name: dbUser.name,
          email: dbUser.email,
          image: dbUser.image,
        };
      }
    } catch {
      // Fall back to JWT session user on transient DB errors so public pages never crash
    }
  }

  return (
    <AssistantDrawerProvider>
      <div className="flex min-h-screen flex-col text-[#282828]">
        <Header user={headerUser} />
        <main className="flex-1">{children}</main>
      </div>
    </AssistantDrawerProvider>
  );
}
