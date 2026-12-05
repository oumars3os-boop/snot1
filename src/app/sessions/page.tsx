import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/auth";
import Header from "@/components/Header";
import SessionsManager from "@/components/SessionsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Appareils — SNOT" };

export default async function SessionsPage() {
  const admin = await getAdminUser();
  if (!admin) redirect("/login");
  return (
    <>
      <Header user={admin} />
      <main className="mx-auto max-w-3xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold">Appareils connectés</h1>
        <SessionsManager />
      </main>
    </>
  );
}
