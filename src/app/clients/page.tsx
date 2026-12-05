import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/auth";
import Header from "@/components/Header";
import ClientsManager from "@/components/ClientsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Clients — SNOT" };

export default async function ClientsPage() {
  const admin = await getAdminUser();
  if (!admin) redirect("/login");
  return (
    <>
      <Header user={admin} />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold">Clients</h1>
        <ClientsManager />
      </main>
    </>
  );
}
