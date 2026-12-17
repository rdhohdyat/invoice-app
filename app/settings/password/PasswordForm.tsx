"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Input, useToast } from "@/app/components/ui";
import { useAuth } from "@/app/providers/AuthProvider";

type PasswordFormProps = {
  accountId: string;
  email?: string;
  recoverySession?: string;
};

const minimumLength = 8;
const expiredMessage = "Your session has changed. Sign in again or request a new reset link.";

type PasswordField = "currentPassword" | "newPassword" | "confirmPassword";
type FormError = { message: string; field?: PasswordField };

function authError(code?: string): FormError {
  switch (code) {
    case "invalid_credentials":
    case "current_password_mismatch":
      return { field: "currentPassword", message: "The current password is incorrect. Check it and try again." };
    case "same_password":
      return { field: "newPassword", message: "Choose a password different from your current one." };
    case "weak_password":
      return { field: "newPassword", message: "Choose a stronger password. Try a longer phrase with numbers and symbols." };
    case "over_request_rate_limit":
      return { message: "Too many attempts. Wait a few minutes before trying again." };
    case "session_expired":
    case "session_not_found":
    case "reauthentication_needed":
      return { message: expiredMessage };
    default:
      return { message: "Could not update your password. Check your connection and try again." };
  }
}

export function PasswordForm({ accountId, email, recoverySession }: PasswordFormProps) {
  const { supabase, user, loading } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [visible, setVisible] = useState(false);
  const [updated, setUpdated] = useState(false);
  const title = recoverySession ? "Reset password" : "Change password";
  const inputType = visible ? "text" : "password";

  function passwordField(name: PasswordField, label: string) {
    const invalid = error?.field === name;
    const isNew = name === "newPassword";
    return (
      <div>
        <Input
          name={name}
          label={label}
          type={inputType}
          autoComplete={name === "currentPassword" ? "current-password" : "new-password"}
          aria-invalid={invalid}
          aria-describedby={invalid ? "password-error" : isNew ? "password-hint" : undefined}
          className="min-h-11 sm:min-h-10 aria-invalid:border-red-400"
          minLength={isNew ? minimumLength : undefined}
          onChange={() => { if (error) setError(null); }}
          required
        />
        {invalid ? (
          <p id="password-error" role="alert" className="mt-1.5 text-sm text-red-300">{error.message}</p>
        ) : isNew && (
          <p id="password-hint" className="mt-1.5 text-xs text-gray-400">
            Use at least {minimumLength} characters.
          </p>
        )}
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || updated) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const current = String(fields.get("currentPassword") ?? "");
    const password = String(fields.get("newPassword") ?? "");

    if (user?.id !== accountId || !email || email !== user.email) return setError({ message: expiredMessage });
    if (!recoverySession && !current) return setError({ field: "currentPassword", message: "Enter your current password." });
    if (password.length < minimumLength || !password.trim()) {
      return setError({ field: "newPassword", message: `Use at least ${minimumLength} characters, including a non-space character.` });
    }
    if (password === current) return setError(authError("same_password"));
    if (password !== fields.get("confirmPassword")) {
      return setError({ field: "confirmPassword", message: "The new passwords do not match. Enter them again." });
    }

    setSaving(true);
    setError(null);
    try {
      if (recoverySession) {
        const { data } = await supabase.auth.getClaims();
        if (data?.claims.sub !== accountId || data.claims.session_id !== recoverySession) {
          return setError({ message: expiredMessage });
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password: current });
        if (error) return setError(authError(error.code));
        if (data.user.id !== accountId) return setError({ message: expiredMessage });
      }

      const { error } = await supabase.auth.updateUser({
        password,
        ...(!recoverySession && { current_password: current }),
      });
      if (error) return setError(authError(error.code));

      form.reset();
      setVisible(false);
      setUpdated(true);
    } catch {
      return setError(authError());
    } finally {
      setSaving(false);
    }

    if (recoverySession) {
      try {
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw error;
      } catch {
        setError({ message: "Your password was reset. Sign out manually before signing in again." });
        return;
      }
      queryClient.clear();
      showToast("Password reset. Sign in with your new password.", "success");
      router.replace("/login");
    } else {
      showToast("Password changed.", "success");
      router.replace("/settings");
    }
  }

  return (
    <div className="max-w-lg">
      <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
      <p className="mt-1 mb-5 break-words text-sm text-gray-400">{email}</p>
      <form
        method="post"
        onSubmit={handleSubmit}
        aria-busy={saving}
        className="rounded-xl2 bg-surface border border-gray-100"
      >
        <fieldset disabled={saving || updated || loading} className="min-w-0 px-5 pt-5 space-y-4">
          <input type="hidden" name="username" autoComplete="username" value={email ?? ""} />
          {!recoverySession && passwordField("currentPassword", "Current password")}
          {passwordField("newPassword", "New password")}
          {passwordField("confirmPassword", "Confirm new password")}
          <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-xs text-gray-500 hover:text-gray-800">
            <input
              type="checkbox"
              className="size-4 accent-brand-500 focus-visible:outline-2 focus-visible:outline-brand-500"
              checked={visible}
              onChange={event => setVisible(event.target.checked)}
            />
            Show passwords
          </label>
        </fieldset>
        {error && !error.field && <p role="alert" className="mx-5 mt-2 text-sm text-red-300">{error.message}</p>}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-4 border-t border-gray-100 px-5 py-3">
          {!saving && (
            <Link
              href="/settings"
              className="inline-flex min-h-11 items-center rounded text-[13px] text-gray-500 hover:text-gray-900 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              {updated ? "Back to settings" : "Cancel"}
            </Link>
          )}
          <Button type="submit" className="min-h-11 sm:min-h-9" disabled={updated || loading} isLoading={saving}>
            {saving ? "Saving..." : updated ? "Password updated" : title}
          </Button>
        </div>
      </form>
    </div>
  );
}
