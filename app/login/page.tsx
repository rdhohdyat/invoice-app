"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input, Button, Modal, useToast } from "@/app/components/ui";
import { createClient } from "@/utils/supabase/client";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const authError = searchParams.get("error");
  const { showToast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const [isResetOpen, setIsResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [isResetting, setIsResetting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      showToast("Email and password are required.", "warning");
      return;
    }

    setIsLoading(true);
    const supabase = createClient();

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      showToast(error.message || "Sign in failed. Check your email and password.", "error");
      setIsLoading(false);
      return;
    }

    showToast("Signed in. Redirecting to dashboard...", "success");
    router.push("/");
    router.refresh();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) {
      showToast("Enter your account email address.", "warning");
      return;
    }

    setIsResetting(true);
    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(resetEmail.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/settings/password`,
    });

    if (error) {
      showToast(error.message || "Could not send reset email.", "error");
    } else {
      showToast("Password reset link sent. Check your inbox.", "success");
      setIsResetOpen(false);
      setResetEmail("");
    }
    setIsResetting(false);
  };

  return (
    <section className="min-h-screen flex items-center justify-center px-4 py-10 bg-background">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3 mb-7">
          <img
            src="/fim-icon.png"
            alt="FIM"
            width={36}
            height={36}
            className="w-9 h-9 object-contain shrink-0"
          />
          <div className="leading-tight">
            <p className="font-bold text-base tracking-tight text-gray-900">FIM</p>
            <p className="text-xs text-gray-400">Freelancer Invoice Manager</p>
          </div>
        </div>

        <div className="bg-surface border border-gray-100 rounded-xl2 shadow-card p-7">
          <h1 className="text-xl font-semibold text-gray-900 mb-1">Welcome back</h1>
          <p className="text-sm text-gray-400 mb-6">Sign in to manage your invoices.</p>

          {authError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-900 bg-red-50 px-3 py-2.5 text-xs text-red-300"
            >
              {authError}
            </div>
          )}

          <form className="space-y-4" onSubmit={handleLogin}>
            <Input
              label="Email"
              type="email"
              placeholder="you@email.com"
              icon="solar:letter-linear"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              icon="solar:lock-password-linear"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  setResetEmail(email);
                  setIsResetOpen(true);
                }}
                className="text-xs font-medium text-brand-600 hover:text-brand-400 hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <Button variant="primary" className="w-full mt-2" isLoading={isLoading} type="submit">
              Sign In
            </Button>
          </form>
        </div>
      </div>

      <Modal
        isOpen={isResetOpen}
        onClose={() => setIsResetOpen(false)}
        title="Reset password"
        maxWidth="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <p className="text-sm text-gray-400">
            Enter your email and we will send a password reset link.
          </p>
          <Input
            label="Email"
            type="email"
            placeholder="you@email.com"
            icon="solar:letter-linear"
            value={resetEmail}
            onChange={(e) => setResetEmail(e.target.value)}
          />
          <div className="flex gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => setIsResetOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" className="flex-1" isLoading={isResetting}>
              Send Link
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <LoginContent />
    </Suspense>
  );
}
