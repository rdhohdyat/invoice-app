"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { invoiceDay, invoiceStatus } from "./invoiceAccounting";
import { useAuth } from "@/app/providers/AuthProvider";
import type { Client, Invoice, InvoiceItem, InvoicePayment, Profile, Service } from "@/app/lib/types";

export interface InvoiceRow extends Omit<Invoice, "clients"> {
  clients?: Pick<Client, "name" | "company"> | null;
  invoice_payments?: Pick<InvoicePayment, "amount" | "paid_at">[];
}

export interface InvoiceDetailRow extends Omit<Invoice, "clients"> {
  clients?: Client | null;
  invoice_items?: InvoiceItem[] | null;
  invoice_payments?: InvoicePayment[] | null;
}

export interface ClientDetailResult {
  client: Client | null;
  invoices: Invoice[];
}

export const queryKeys = {
  profile: (userId?: string) => ["profile", userId] as const,
  invoices: (userId?: string) => ["invoices", userId] as const,
  invoiceDetail: (invoiceId?: string | null) => ["invoice", invoiceId] as const,
  clients: (userId?: string) => ["clients", userId] as const,
  clientDetail: (clientId?: string | null) => ["client", clientId] as const,
  services: (userId?: string) => ["services", userId] as const,
};

export function useProfile() {
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.profile(userId),
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId!)
        .maybeSingle();

      if (error) throw error;
      return (data as Profile | null) ?? null;
    },
  });
}

export function useInvoiceDay() {
  const [day, setDay] = useState(() => invoiceDay());
  useEffect(() => {
    const refresh = () => setDay(invoiceDay());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return day;
}

export function useInvoices(includeTrash = false) {
  const today = useInvoiceDay();
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.invoices(userId),
    enabled: Boolean(userId),
    select: useCallback((rows: InvoiceRow[]) => rows.filter(row => includeTrash || !row.deleted_at)
      .map(row => ({ ...row, status: invoiceStatus(row, today) })), [includeTrash, today]),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*, clients(name, company), invoice_payments(amount, paid_at)")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data as InvoiceRow[]) ?? [];
    },
  });
}

export function useInvoiceDetail(invoiceId: string | null | undefined) {
  const today = useInvoiceDay();
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.invoiceDetail(invoiceId),
    enabled: Boolean(userId && invoiceId),
    select: useCallback((row: InvoiceDetailRow | null) => row && !row.deleted_at
      ? { ...row, storedStatus: row.status, status: invoiceStatus(row, today) }
      : null, [today]),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*, clients(*), invoice_items(*), invoice_payments(*)")
        .eq("id", invoiceId!)
        .maybeSingle();

      if (error) throw error;
      return (data as InvoiceDetailRow | null) ?? null;
    },
  });
}

export function useClients() {
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.clients(userId),
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("*")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data as Client[]) ?? [];
    },
  });
}

export function useClientDetail(clientId: string | null | undefined) {
  const today = useInvoiceDay();
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.clientDetail(clientId),
    enabled: Boolean(userId && clientId),
    select: useCallback((result: ClientDetailResult) => ({
      ...result,
      invoices: result.invoices.filter(row => !row.deleted_at)
        .map(row => ({ ...row, status: invoiceStatus(row, today) })),
    }), [today]),
    queryFn: async (): Promise<ClientDetailResult> => {
      const [{ data: clientData, error: clientErr }, { data: invData, error: invErr }] =
        await Promise.all([
          supabase.from("clients").select("*").eq("id", clientId!).maybeSingle(),
          supabase
            .from("invoices")
            .select("*")
            .eq("client_id", clientId!)
            .order("created_at", { ascending: false }),
        ]);

      if (clientErr) throw clientErr;
      if (invErr) throw invErr;

      return {
        client: (clientData as Client | null) ?? null,
        invoices: (invData as Invoice[]) ?? [],
      };
    },
  });
}

export function useServices() {
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.services(userId),
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select("*")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data as Service[]) ?? [];
    },
  });
}
