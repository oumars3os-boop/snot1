import { Suspense } from "react";
import { headers } from "next/headers";
import AuthForm from "@/components/AuthForm";
import { getHostMode, readHostEnv } from "@/lib/hosts";

export const metadata = { title: "Premier compte — SNOT" };
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const h = await headers();
  const env = readHostEnv();
  const split = env.adminHosts.length > 0 || env.clientHosts.length > 0 || Boolean(env.adminSubdomain || env.clientSubdomain);
  const audience = split ? getHostMode(h.get("x-forwarded-host") ?? h.get("host"), env) : "any";
  return (
    <Suspense fallback={null}>
      <AuthForm mode="register" audience={audience} />
    </Suspense>
  );
}
