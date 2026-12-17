"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { Button, StatusBadge } from "@/app/components/ui";
import ApexChart from "@/app/components/ApexChart";
import { ApexOptions } from "apexcharts";
import { useAuth } from "@/app/providers/AuthProvider";
import { useInvoiceDay, useInvoices, useProfile } from "@/app/lib/queries";
import { canReceivePayment, monthlyReceipts } from "@/app/lib/invoiceAccounting";
import { InvoiceStatus } from "@/app/lib/types";

/*
 * Dashboard job: tell the freelancer who still owes them money and what is
 * past due, so they know whom to follow up with. Totals and the monthly chart
 * support that; the "Waiting for payment" list is the main content.
 */

interface DashboardInvoice {
  id: string;
  amount: number;
  paidAmount: number;
  remaining: number;
  clientName: string;
  date: string;
  dueDate: string;
  number: string;
  status: InvoiceStatus;
}

interface OpenInvoice extends DashboardInvoice {
  daysPastDue: number;
}

const rupiah = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const compactAmount = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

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
  const { user, loading: authLoading } = useAuth();
  const { data: profile } = useProfile();
  const {
    data: invoices,
    isLoading: invoicesLoading,
    error: invoicesError,
    refetch: refetchInvoices,
  } = useInvoices();

  const loading = authLoading || (invoicesLoading && !invoices);
  const loadError = invoicesError ? (invoicesError as Error).message || "Could not load invoices." : null;
  const userName = profile?.full_name
    ? profile.full_name.split(" ")[0]
    : user?.email
      ? user.email.split("@")[0]
      : "";

  const today = useInvoiceDay();
  const { totals, openInvoices, recentInvoices, months, received } = useMemo(() => {
    if (!invoices) {
      return {
        totals: { collected: 0, outstanding: 0, pastDue: 0, openCount: 0, invoiceCount: 0 },
        openInvoices: [] as OpenInvoice[],
        recentInvoices: [] as DashboardInvoice[],
        months: [] as string[],
        received: [] as number[],
      };
    }

    const mapped: DashboardInvoice[] = invoices.map((inv) => {
      const amount = Number(inv.total) || 0;
      const paidAmount = Number(inv.paid_amount) || 0;
      const remaining = Math.max(0, amount - paidAmount);
      return {
        id: inv.id,
        amount,
        paidAmount,
        remaining,
        clientName: inv.clients?.name || inv.clients?.company || "No client",
        date: inv.date,
        dueDate: inv.due_date,
        number: inv.number,
        status: inv.status as InvoiceStatus,
      };
    });

    // Drafts and cancelled invoices are not money anyone owes.
    const issued = mapped.filter((inv) => inv.status !== "draft" && inv.status !== "cancelled");

    let collected = 0;
    let outstanding = 0;
    let pastDue = 0;
    const open: OpenInvoice[] = [];

    issued.forEach((inv) => {
      collected += inv.paidAmount;
      if (canReceivePayment(inv.status) && inv.remaining > 0) {
        const daysPastDue = inv.dueDate ? daysBetween(inv.dueDate, today) : 0;
        outstanding += inv.remaining;
        if (inv.status === "overdue") pastDue += inv.remaining;
        open.push({ ...inv, daysPastDue });
      }
    });

    open.sort((a, b) => Number(!a.dueDate) - Number(!b.dueDate) || b.daysPastDue - a.daysPastDue);

    return {
      totals: { collected, outstanding, pastDue, openCount: open.length, invoiceCount: issued.length },
      openInvoices: open,
      recentInvoices: mapped.slice(0, 5),
      ...monthlyReceipts(invoices, today),
    };
  }, [invoices, today]);

  const axisColor = "#9e9e9e";
  const gridColor = "#262626";

  const revenueChartOptions: ApexOptions = {
    chart: {
      type: "bar",
      toolbar: { show: false },
      fontFamily: "var(--font-sans-jakarta), system-ui, sans-serif",
      background: "transparent",
    },
    theme: { mode: "dark" },
    colors: ["#01cb78"],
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
      theme: "dark",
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
        formatter: (val) => `Rp ${compactAmount.format(val)}`,
        style: { colors: axisColor, fontSize: "11px" },
      },
    },
  };

  const revenueChartSeries = [
    { name: "Received", data: received },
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
    <div className="mx-auto max-w-6xl">
      <div className="flex items-center justify-between gap-3 mb-4 md:mb-6">
        <div className="min-w-0">
          <h1 className="truncate text-lg md:text-2xl font-semibold text-gray-900">
            {userName ? `Good day, ${userName}` : "Good day"}
          </h1>
          {!loadError && <p className="hidden md:block text-sm text-gray-500 mt-1">{summary}</p>}
        </div>
        <Link href="/invoices/create" aria-label="Create Invoice"
          className="inline-flex min-h-11 md:min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-brand-500 px-3 text-[13px] font-semibold text-neutral-950 hover:bg-brand-400 active:bg-brand-300">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <span className="md:hidden">New invoice</span>
          <span className="hidden md:inline">Create Invoice</span>
        </Link>
      </div>

      {loadError && (
        <div role="alert" className="mb-6 flex items-center justify-between gap-3 rounded-xl2 border border-red-900 bg-red-50 px-4 py-3 text-sm text-red-300">
          <span className="[overflow-wrap:anywhere]">Could not load your invoices: {loadError}</span>
          <Button variant="secondary" size="sm" onClick={() => refetchInvoices()}>
            Try again
          </Button>
        </div>
      )}

      {!loadError && <>
      <section
        aria-label="Payment summary"
        className="bg-surface border border-gray-100 rounded-xl2 flex flex-wrap mb-4 md:mb-6 [overflow-wrap:anywhere]"
      >
        <div className="basis-full p-4 border-b border-gray-100 lg:flex-1 lg:basis-auto lg:border-b-0 lg:border-r lg:p-5">
          <p className="text-sm text-gray-500">Outstanding</p>
          <p className="mt-1 text-2xl lg:text-3xl font-semibold text-gray-900 tabular-nums">
            {loading ? "–" : rupiah(totals.outstanding)}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {loading ? " " : `${totals.openCount} unpaid ${totals.openCount === 1 ? "invoice" : "invoices"}`}
          </p>
        </div>
        <div className="flex-auto p-4 lg:p-5">
          <p className="text-sm text-gray-500">Past due</p>
          <p
            className={`mt-1 text-base lg:text-xl font-semibold tabular-nums ${
              totals.pastDue > 0 ? "text-red-400" : "text-gray-900"
            }`}
          >
            {loading ? "–" : rupiah(totals.pastDue)}
          </p>
          <p className="hidden lg:block mt-1 text-xs text-gray-500">Included in outstanding</p>
        </div>
        <div className="flex-auto p-4 lg:p-5 border-l border-gray-100">
          <p className="text-sm text-gray-500">Collected</p>
          <p className="mt-1 text-base lg:text-xl font-semibold text-brand-300 tabular-nums">
            {loading ? "–" : rupiah(totals.collected)}
          </p>
          <p className="hidden lg:block mt-1 text-xs text-gray-500">Includes partial payments</p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-4 md:gap-6 md:mb-6">
        {/* Who to follow up with */}
        <section className="min-w-0 lg:col-span-2 bg-surface border border-gray-100 rounded-xl2 flex flex-col">
          <div className="px-4 pt-4 pb-3 md:px-5 md:pt-5">
            <h2 className="font-semibold text-gray-900">Waiting for payment</h2>
            {openInvoices.length > 1 && <p className="mt-1 text-xs text-gray-500">Most overdue first</p>}
          </div>

          {loading ? (
            <p className="px-5 pb-5 text-sm text-gray-500">Loading unpaid invoices...</p>
          ) : openInvoices.length === 0 ? (
            <div className="px-5 pb-6 pt-2 flex-1 flex flex-col items-start justify-center">
              <Icon icon="solar:check-circle-bold-duotone" className="text-2xl text-brand-500 mb-2" aria-hidden />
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
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 md:px-5 py-3 hover:bg-gray-50 active:bg-gray-100 transition-colors"
                  >
                    <div className="min-w-0 flex-1 basis-32">
                      <p className="text-sm font-medium text-gray-900 truncate">{inv.clientName}</p>
                      <p className="mt-0.5 truncate font-mono text-xs text-gray-400">{inv.number}</p>
                      <p
                        className={`mt-1 text-xs [overflow-wrap:anywhere] ${
                          inv.daysPastDue > 0 ? "text-red-400 font-medium" : "text-gray-500"
                        }`}
                      >
                        {dueLabel(inv)}
                      </p>
                    </div>
                    <div className="ml-auto text-right [overflow-wrap:anywhere]">
                      <p className="text-sm font-semibold text-gray-900 tabular-nums">{rupiah(inv.remaining)}</p>
                      {inv.paidAmount > 0 && inv.remaining < inv.amount && (
                        <p className="mt-1 text-xs text-gray-400 tabular-nums">of {rupiah(inv.amount)}</p>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {openInvoices.length > 6 && (
            <Link
              href="/invoices"
              className="px-5 py-3 border-t border-gray-100 text-sm font-medium text-brand-300 hover:underline"
            >
              See all {openInvoices.length} unpaid invoices
            </Link>
          )}
        </section>

        {/* Monthly chart */}
        <section className="min-w-0 lg:col-span-3 bg-surface border border-gray-100 rounded-xl2 p-4 md:p-5">
          <h2 className="font-semibold text-gray-900">Payments received</h2>
          <p className="mt-1 text-xs text-gray-500">Last 6 months, by payment date</p>
          {invoices?.some(inv => Number(inv.paid_amount) > 0 && !inv.invoice_payments?.length) && (
            <p className="mt-1 text-xs text-gray-400">
              Payments without a date count toward Collected but are excluded from this chart.
            </p>
          )}
          {loading ? (
            <div className="h-[240px] flex items-center justify-center text-sm text-gray-500">Loading chart...</div>
          ) : !received.some(amount => amount > 0) ? (
            <p className="min-h-24 md:min-h-48 flex items-center justify-center text-sm text-gray-500">
              No payments recorded in this period.
            </p>
          ) : (
            <ApexChart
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
        <div className="flex items-center justify-between px-4 py-1.5 md:px-5 md:py-3">
          <h2 className="font-semibold text-gray-900">Recent invoices</h2>
          <Link
            href="/invoices"
            className="inline-flex min-h-11 items-center text-sm font-medium text-brand-300 hover:underline"
          >
            View all
          </Link>
        </div>

        {loading ? (
          <p className="px-5 pb-5 text-sm text-gray-500">Loading recent invoices...</p>
        ) : recentInvoices.length === 0 ? (
          <div className="px-5 pb-6">
            <p className="text-sm text-gray-500">You have not created any invoices yet.</p>
            <Link href="/invoices/create" className="inline-block mt-2 text-sm font-medium text-brand-300 hover:underline">
              Create your first invoice
            </Link>
          </div>
        ) : (
          <>
          <ul className="divide-y divide-gray-100 border-t border-gray-100 xl:hidden">
            {recentInvoices.map(inv => (
              <li key={inv.id}>
                <Link href={`/invoices/${inv.id}`} className="block px-4 py-3 active:bg-gray-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-gray-900">{inv.clientName}</span>
                    <StatusBadge status={inv.status} />
                  </div>
                  <p className="truncate font-mono text-xs text-gray-400">{inv.number}</p>
                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">{rupiah(inv.amount)}</span>
                    {inv.date && <span className="text-xs text-gray-400">Issued {shortDate.format(new Date(inv.date))}</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden xl:block overflow-x-auto">
            <table className="w-full text-sm md:text-[13px] [overflow-wrap:anywhere]">
              <thead className="sticky top-0 z-10 bg-gray-50">
                <tr className="text-left text-gray-500 text-xs border-y border-gray-100">
                  <th scope="col" className="font-medium px-4 py-2.5">Invoice</th>
                  <th scope="col" className="font-medium px-4 py-2.5">Client</th>
                  <th scope="col" className="font-medium px-4 py-2.5">Issued</th>
                  <th scope="col" className="font-medium px-4 py-2.5">Due</th>
                  <th scope="col" className="font-medium px-4 py-2.5">Status</th>
                  <th scope="col" className="font-medium px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recentInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 md:py-2">
                      <Link
                        href={`/invoices/${inv.id}`}
                        className="font-mono font-medium text-gray-900 hover:text-brand-300 hover:underline"
                      >
                        {inv.number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 md:py-2 text-gray-700">{inv.clientName}</td>
                    <td className="px-4 py-3 md:py-2 text-gray-500 whitespace-nowrap">{inv.date}</td>
                    <td className="px-4 py-3 md:py-2 text-gray-500 whitespace-nowrap">{inv.dueDate || "–"}</td>
                    <td className="px-4 py-3 md:py-2">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-4 py-3 md:py-2 text-right font-medium text-gray-900 whitespace-nowrap">{rupiah(inv.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
      </>}
    </div>
  );
}
