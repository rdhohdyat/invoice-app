"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Input, Button, useToast } from "@/app/components/ui";
import { createClient } from "@/utils/supabase/client";

export default function RegisterPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!fullName || !email || !password) {
      showToast("All fields are required.", "warning");
      return;
    }
    if (password !== confirmPassword) {
      showToast("Passwords do not match.", "error");
      return;
    }
    if (password.length < 6) {
      showToast("Password must be at least 6 characters.", "warning");
      return;
    }

    setIsLoading(true);
    const supabase = createClient();

    const origin = window.location.origin;
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${origin}/auth/callback`,
      },
    });

    if (error) {
      showToast(error.message || "Registration failed. Please try again.", "error");
      setIsLoading(false);
      return;
    }

    showToast("Account created. Check your email to confirm.", "success");
    router.push("/login");
  };

  return (
    <section className="min-h-screen flex items-center justify-center px-4 py-10 bg-background">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <img
            src="/fim-logo-dark.png"
            alt="FIM - Freelancer Invoice Manager"
            width={144}
            height={48}
            className="h-12 w-auto object-contain mb-2"
          />
          <p className="text-xs font-medium text-gray-400 tracking-wide">
            Freelancer Invoice Manager
          </p>
        </div>

        <div className="bg-surface border border-gray-100 rounded-xl2 shadow-card p-7">
          <h1 className="text-xl font-semibold text-gray-900 mb-1">Create your account</h1>
          <p className="text-sm text-gray-400 mb-6">Start managing your clients and invoices.</p>

          <form className="space-y-4" onSubmit={handleRegister}>
            <Input
              label="Full name"
              type="text"
              placeholder="Your Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <Input
              label="Email"
              type="email"
              placeholder="you@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Input
              label="Confirm password"
              type="password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />

            <Button variant="primary" className="w-full mt-2" isLoading={isLoading} type="submit">
              Create Account
            </Button>
          </form>
        </div>

        <p className="text-center text-sm text-gray-400 mt-6">
          Already have an account?{" "}
          <Link href="/login" className="text-brand-600 font-medium hover:text-brand-400 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </section>
  );
}
