"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/app/providers/AuthProvider";
import type { Client, Invoice, InvoiceItem, InvoicePayment, Profile, Service } from "@/app/lib/types";

export interface InvoiceRow extends Omit<Invoice, "clients"> {
  clients?: Pick<Client, "name" | "company"> | null;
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

export function useInvoices() {
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.invoices(userId),
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*, clients(name, company)")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data as InvoiceRow[]) ?? [];
    },
  });
}

export function useInvoiceDetail(invoiceId: string | null | undefined) {
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.invoiceDetail(invoiceId),
    enabled: Boolean(userId && invoiceId),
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
  const { user, supabase } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: queryKeys.clientDetail(clientId),
    enabled: Boolean(userId && clientId),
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
