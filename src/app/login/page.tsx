import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getHostMode, readHostEnv, roleAllowedOnHost } from "@/lib/hosts";
import { getCurrentUser } from "@/lib/auth";
import { countUsers } from "@/lib/db";
import type { SP } from "@/lib/params";

export const metadata = { title: "Connexion — SNOT" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<SP> }) {
  const h = await headers();
  const env = readHostEnv();
  const split = env.adminHosts.length > 0 || env.clientHosts.length > 0 || Boolean(env.adminSubdomain || env.clientSubdomain);
  const mode = getHostMode(h.get("x-forwarded-host") ?? h.get("host"), env);
  const audience = split ? mode : "any";

  const sp = await searchParams;
  const reason = Array.isArray(sp.reason) ? sp.reason[0] : sp.reason;
  let notice: string | undefined = reason === "another_device" ? "Votre compte a été connecté sur un autre appareil." : undefined;

  try {
    const user = await getCurrentUser();
    const next = Array.isArray(sp.next) ? sp.next[0] : sp.next;
    if (user && roleAllowedOnHost(mode, user.role)) redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
    if (mode !== "client" && (await countUsers()) === 0) redirect("/register"); // premier lancement : création du compte admin
  } catch (e: any) {
    if (e?.digest?.startsWith?.("NEXT_REDIRECT")) throw e;
    notice = `Base de données inaccessible : ${e?.message ?? "erreur"}`;
  }
  return (
    <Suspense fallback={null}>
      <AuthForm mode="login" audience={audience} notice={notice} />
    </Suspense>
  );
}
