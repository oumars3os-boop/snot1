import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/auth";
import Header from "@/components/Header";
import AiOrganizer from "@/components/AiOrganizer";
import ProgramsManager from "@/components/ProgramsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mes programmes — SNOT" };

export default async function ProgramsPage() {
  const admin = await getAdminUser();
  if (!admin) redirect("/login");
  return (
    <>
      <Header user={admin} />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <h1 className="text-2xl font-bold">Mes programmes</h1>
        <p className="text-sm text-zinc-400">Créez des packs de chaînes réutilisables lors de la création d'un compte client.</p>
        <AiOrganizer />
        <ProgramsManager />
      </main>
    </>
  );
}
