import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { PasswordForm } from "./PasswordForm";

export const metadata = { title: "Password settings | FIM" };

export default async function PasswordPage() {
  const supabase = createClient(await cookies());
  const { data } = await supabase.auth.getClaims();
  if (!data) redirect("/login");

  const { sub, email, amr } = data.claims;
  const recovery = amr?.some(entry =>
    (typeof entry === "string" ? entry : entry.method) === "recovery"
  ) ?? false;

  return (
    <PasswordForm
      accountId={sub}
      email={email}
      recoverySession={recovery ? data.claims.session_id : undefined}
    />
  );
}
