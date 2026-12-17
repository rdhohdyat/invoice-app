"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { Button, StatusBadge } from "@/app/components/ui";
import ApexChart from "@/app/components/ApexChart";
import { ApexOptions } from "apexcharts";
import { createClient } from "@/utils/supabase/client";
import { InvoiceStatus } from "@/app/lib/types";
import { useTheme } from "@/app/components/ThemeProvider";

/*
 * Dashboard job: tell the freelancer who still owes them money and what is
 * past due, so they know whom to follow up with. Totals and the monthly chart
 * support that; the "Waiting for payment" list is the main content.
 */

interface DashboardInvoice {
  id: string;
  amount: number;
  clientName: string;
  date: string;
  dueDate: string;
  number: string;
  status: InvoiceStatus;
}

interface OpenInvoice extends DashboardInvoice {
  daysPastDue: number;
}

const OPEN_STATUSES: InvoiceStatus[] = ["unpaid", "sent", "overdue"];

const rupiah = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const daysBetween = (fromISO: string, toISO: string) =>
  Math.round((Date.parse(toISO) - Date.parse(fromISO)) / 86_400_000);

function dueLabel(inv: OpenInvoice) {
  if (!inv.dueDate) return "No due date";
  if (inv.daysPastDue > 0) return `${inv.daysPastDue} ${inv.daysPastDue === 1 ? "day" : "days"} past due`;
  if (inv.daysPastDue === 0) return "Due today";
  const left = -inv.daysPastDue;
  return `Due in ${left} ${left === 1 ? "day" : "days"}`;
}

export default function DashboardPage() {
  const { isDark } = useTheme();
  const [userName, setUserName] = useState<string>("");
  const [totals, setTotals] = useState({ collected: 0, outstanding: 0, pastDue: 0, openCount: 0, invoiceCount: 0 });
  const [openInvoices, setOpenInvoices] = useState<OpenInvoice[]>([]);
  const [recentInvoices, setRecentInvoices] = useState<DashboardInvoice[]>([]);
  const [months, setMonths] = useState<string[]>([]);
  const [paidByMonth, setPaidByMonth] = useState<number[]>([]);
  const [openByMonth, setOpenByMonth] = useState<number[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const supabase = createClient();

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .single();

    if (profile?.full_name) {
      setUserName(profile.full_name.split(" ")[0]);
    } else if (user.email) {
      setUserName(user.email.split("@")[0]);
    }

    const { data: invoices, error } = await supabase
      .from("invoices")
      .select("*, clients(name, company)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error || !invoices) {
      setLoadError(error?.message || "Could not load invoices.");
      setLoading(false);
      return;
    }

    const today = todayISO();
    const mapped: DashboardInvoice[] = invoices.map((inv) => ({
      id: inv.id,
      amount: Number(inv.total) || 0,
      clientName: inv.clients?.name || inv.clients?.company || "No client",
      date: inv.date,
      dueDate: inv.due_date,
      number: inv.number,
      status: inv.status as InvoiceStatus,
    }));

    // Drafts and cancelled invoices are not money anyone owes.
    const issued = mapped.filter((inv) => inv.status !== "draft" && inv.status !== "cancelled");

    let collected = 0;
    let outstanding = 0;
    let pastDue = 0;
    const open: OpenInvoice[] = [];

    issued.forEach((inv) => {
      if (inv.status === "paid") {
        collected += inv.amount;
      } else if (OPEN_STATUSES.includes(inv.status)) {
        const daysPastDue = inv.dueDate ? daysBetween(inv.dueDate, today) : 0;
        outstanding += inv.amount;
        // Past due when marked overdue, or still unpaid after its due date.
        if (inv.status === "overdue" || daysPastDue > 0) pastDue += inv.amount;
        open.push({ ...inv, daysPastDue: inv.status === "overdue" ? Math.max(daysPastDue, 1) : daysPastDue });
      }
    });

    open.sort((a, b) => b.daysPastDue - a.daysPastDue);

    setTotals({ collected, outstanding, pastDue, openCount: open.length, invoiceCount: issued.length });
    setOpenInvoices(open);
    setRecentInvoices(mapped.slice(0, 5));

    // Issued value per month for the last 6 months, split into paid and open.
    const now = new Date();
    const keys: { month: number; year: number }[] = [];
    const labels: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.push({ month: d.getMonth(), year: d.getFullYear() });
      labels.push(d.toLocaleString("en-US", { month: "short" }));
    }
    const paid = new Array(6).fill(0);
    const unpaid = new Array(6).fill(0);
    issued.forEach((inv) => {
      const d = new Date(inv.date);
      if (isNaN(d.getTime())) return;
      const idx = keys.findIndex((k) => k.year === d.getFullYear() && k.month === d.getMonth());
      if (idx === -1) return;
      if (inv.status === "paid") paid[idx] += inv.amount;
      else unpaid[idx] += inv.amount;
    });
    setMonths(labels);
    setPaidByMonth(paid);
    setOpenByMonth(unpaid);

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const axisColor = isDark ? "#9aa8bc" : "#6b7280";
  const gridColor = isDark ? "#233048" : "#eef0f3";

  const revenueChartOptions: ApexOptions = {
    chart: {
      type: "bar",
      stacked: true,
      toolbar: { show: false },
      fontFamily: "var(--font-fredoka), system-ui, sans-serif",
      background: "transparent",
    },
    theme: { mode: isDark ? "dark" : "light" },
    colors: ["#059669", isDark ? "#b45309" : "#f59e0b"],
    dataLabels: { enabled: false },
    grid: { borderColor: gridColor, strokeDashArray: 4 },
    legend: {
      position: "top",
      horizontalAlign: "left",
      fontSize: "12px",
      labels: { colors: axisColor },
      markers: { size: 6 },
    },
    plotOptions: {
      bar: { borderRadius: 4, borderRadiusApplication: "end", borderRadiusWhenStacked: "last", columnWidth: "42%" },
    },
    states: { hover: { filter: { type: "darken" } } },
    tooltip: {
      theme: isDark ? "dark" : "light",
      y: { formatter: (val) => rupiah(val) },
    },
    xaxis: {
      categories: months,
      labels: { style: { colors: axisColor, fontSize: "12px" } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: {
      labels: {
        formatter: (val) =>
          val >= 1_000_000 ? `Rp ${(val / 1_000_000).toFixed(1)}M` : `Rp ${(val / 1000).toFixed(0)}k`,
        style: { colors: axisColor, fontSize: "11px" },
      },
    },
  };

  const revenueChartSeries = [
    { name: "Paid", data: paidByMonth },
    { name: "Still open", data: openByMonth },
  ];

  const summary = loading
    ? "Loading your invoices..."
    : totals.invoiceCount === 0
      ? "No invoices yet. Create your first one to start tracking payments."
      : totals.openCount === 0
        ? "Every issued invoice is paid. Nothing to follow up on."
        : `${rupiah(totals.outstanding)} is still open across ${totals.openCount} ${
            totals.openCount === 1 ? "invoice" : "invoices"
          }${totals.pastDue > 0 ? `, ${rupiah(totals.pastDue)} of it past due.` : "."}`;

  return (
    <div className="max-w-6xl">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">
            {userName ? `Good day, ${userName}` : "Good day"}
          </h1>
          <p className="text-sm text-gray-500 mt-1">{summary}</p>
        </div>
        <Link href="/invoices/create" tabIndex={-1}>
          <Button variant="primary" icon="solar:add-circle-bold">
            Create Invoice
          </Button>
        </Link>
      </div>

      {loadError && (
        <div role="alert" className="mb-6 flex items-center justify-between gap-3 rounded-xl2 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          <span>Could not load your invoices: {loadError}</span>
          <Button variant="secondary" size="sm" onClick={loadDashboardData}>
            Try again
          </Button>
        </div>
      )}

      {/* Money summary: one strip, the open amount leads. */}
      <section
        aria-label="Payment summary"
        className="bg-surface border border-gray-100 rounded-xl2 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 mb-6"
      >
        <div className="p-5">
          <p className="text-sm text-gray-500">Still open</p>
          <p className="mt-1 text-3xl font-semibold text-gray-900 tabular-nums">
            {loading ? "–" : rupiah(totals.outstanding)}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {loading ? " " : `${totals.openCount} unpaid ${totals.openCount === 1 ? "invoice" : "invoices"}`}
          </p>
        </div>
        <div className="p-5">
          <p className="text-sm text-gray-500">Past due</p>
          <p
            className={`mt-1 text-xl font-semibold tabular-nums ${
              totals.pastDue > 0 ? "text-red-600 dark:text-red-400" : "text-gray-900"
            }`}
          >
            {loading ? "–" : rupiah(totals.pastDue)}
          </p>
          <p className="mt-1 text-xs text-gray-500">Unpaid after the due date</p>
        </div>
        <div className="p-5">
          <p className="text-sm text-gray-500">Collected</p>
          <p className="mt-1 text-xl font-semibold text-gray-900 tabular-nums">
            {loading ? "–" : rupiah(totals.collected)}
          </p>
          <p className="mt-1 text-xs text-gray-500">All paid invoices</p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
        {/* Who to follow up with */}
        <section className="lg:col-span-2 bg-surface border border-gray-100 rounded-xl2 flex flex-col">
          <div className="px-5 pt-5 pb-3">
            <h2 className="font-semibold text-gray-900">Waiting for payment</h2>
            <p className="text-sm text-gray-500">Most overdue first</p>
          </div>

          {loading ? (
            <p className="px-5 pb-5 text-sm text-gray-500">Loading unpaid invoices...</p>
          ) : openInvoices.length === 0 ? (
            <div className="px-5 pb-6 pt-2 flex-1 flex flex-col items-start justify-center">
              <Icon icon="solar:check-circle-bold-duotone" className="text-2xl text-emerald-600 mb-2" aria-hidden />
              <p className="text-sm font-medium text-gray-800">No one owes you money right now.</p>
              <p className="text-sm text-gray-500 mt-0.5">
                New invoices you send will show up here until they are paid.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100 border-t border-gray-100">
              {openInvoices.slice(0, 6).map((inv) => (
                <li key={inv.id}>
                  <Link
                    href={`/invoices/${inv.id}`}
                    className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-gray-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{inv.clientName}</p>
                      <p
                        className={`text-xs ${
                          inv.daysPastDue > 0 ? "text-red-600 dark:text-red-400 font-medium" : "text-gray-500"
                        }`}
                      >
                        {inv.number} · {dueLabel(inv)}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-gray-900 tabular-nums shrink-0">{rupiah(inv.amount)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {openInvoices.length > 6 && (
            <Link
              href="/invoices"
              className="px-5 py-3 border-t border-gray-100 text-sm font-medium text-brand-700 dark:text-brand-300 hover:underline"
            >
              See all {openInvoices.length} unpaid invoices
            </Link>
          )}
        </section>

        {/* Monthly chart */}
        <section className="lg:col-span-3 bg-surface border border-gray-100 rounded-xl2 p-5">
          <h2 className="font-semibold text-gray-900">Invoiced per month</h2>
          <p className="text-sm text-gray-500">Last 6 months, by invoice date</p>
          {loading ? (
            <div className="h-[240px] flex items-center justify-center text-sm text-gray-500">Loading chart...</div>
          ) : (
            <ApexChart
              key={isDark ? "dark" : "light"}
              options={revenueChartOptions}
              series={revenueChartSeries}
              type="bar"
              height={240}
            />
          )}
        </section>
      </div>

      {/* Recent Invoices */}
      <section className="bg-surface border border-gray-100 rounded-xl2 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="font-semibold text-gray-900">Recent invoices</h2>
          <Link
            href="/invoices"
            className="text-sm font-medium text-brand-700 dark:text-brand-300 hover:underline"
          >
            View all
          </Link>
        </div>

        {loading ? (
          <p className="px-5 pb-5 text-sm text-gray-500">Loading recent invoices...</p>
        ) : recentInvoices.length === 0 ? (
          <div className="px-5 pb-6">
            <p className="text-sm text-gray-500">You have not created any invoices yet.</p>
            <Link href="/invoices/create" className="inline-block mt-2 text-sm font-medium text-brand-700 dark:text-brand-300 hover:underline">
              Create your first invoice
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 text-xs border-y border-gray-100 bg-gray-50">
                  <th scope="col" className="font-medium px-5 py-2.5">Invoice</th>
                  <th scope="col" className="font-medium px-5 py-2.5">Client</th>
                  <th scope="col" className="font-medium px-5 py-2.5">Issued</th>
                  <th scope="col" className="font-medium px-5 py-2.5">Due</th>
                  <th scope="col" className="font-medium px-5 py-2.5">Status</th>
                  <th scope="col" className="font-medium px-5 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recentInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3">
                      <Link
                        href={`/invoices/${inv.id}`}
                        className="font-medium text-gray-900 hover:text-brand-700 dark:hover:text-brand-300 hover:underline"
                      >
                        {inv.number}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-gray-700">{inv.clientName}</td>
                    <td className="px-5 py-3 text-gray-500">{inv.date}</td>
                    <td className="px-5 py-3 text-gray-500">{inv.dueDate || "–"}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-gray-900">{rupiah(inv.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
