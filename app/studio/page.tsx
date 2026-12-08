import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import ChatApp from "@/components/ChatApp";

export const dynamic = "force-dynamic";

export default async function Studio({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { c } = await searchParams;
  return <ChatApp user={{ id: user.id, name: user.name, email: user.email }} initialConversationId={c ?? null} />;
}
