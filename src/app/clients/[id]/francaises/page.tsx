import { redirect, notFound } from "next/navigation";
import { getAdminUser } from "@/lib/auth";
import { getUserById } from "@/lib/db";
import Header from "@/components/Header";
import ClientChannelsManager from "@/components/ClientChannelsManager";

export const dynamic = "force-dynamic";

export default async function FrenchClientChannelsPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminUser();
  if (!admin) redirect("/login");
  const { id } = await params;
  const client = await getUserById(Number(id));
  if (!client || client.role !== "client") notFound();

  return (
    <>
      <Header user={admin} />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <ClientChannelsManager clientId={client.id} clientPhone={client.phone} frenchOnly />
      </main>
    </>
  );
}
