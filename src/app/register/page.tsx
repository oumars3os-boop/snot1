import { Suspense } from "react";
import AuthForm from "@/components/AuthForm";

export const metadata = { title: "Premier compte — SNOT" };

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <AuthForm mode="register" />
    </Suspense>
  );
}
