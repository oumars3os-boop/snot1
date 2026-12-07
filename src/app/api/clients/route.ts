import { NextRequest, NextResponse } from "next/server";
import { getAdminUser, hashPassword } from "@/lib/auth";
import { listClients, createUser, getUserByPhone, updateClientExpiration, setClientTest24h } from "@/lib/db";
import { normalizePhone, isValidPhone } from "@/lib/phone";

export async function GET() {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  return NextResponse.json({ clients: await listClients() });
}

// L'admin crée les comptes clients (nom, email, téléphone, mot de passe + abonnement classique ou test 24h).
export async function POST(req: NextRequest) {
  if (!(await getAdminUser())) return NextResponse.json({ error: "Admin requis" }, { status: 403 });
  try {
    const body = await req.json();
    const phone = normalizePhone(String(body.phone ?? ""));
    const password = String(body.password ?? "");
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim();
    const test24h = Boolean(body.test24h);
    const months = Number(body.months ?? 1);

    if (!isValidPhone(phone)) return NextResponse.json({ error: "Numéro invalide" }, { status: 400 });
    if (password.length < 6) return NextResponse.json({ error: "Mot de passe trop court (6 min)" }, { status: 400 });
    if (await getUserByPhone(phone)) return NextResponse.json({ error: "Numéro déjà utilisé" }, { status: 409 });

    const user = await createUser(phone, await hashPassword(password), "client", name || undefined, email || undefined);
    if (test24h) {
      await setClientTest24h(user.id);
    } else if (months > 0 && months <= 12) {
      await updateClientExpiration(user.id, months);
    }
    return NextResponse.json({ ok: true, id: user.id, phone: user.phone });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Erreur" }, { status: 500 });
  }
}
