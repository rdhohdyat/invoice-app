import assert from "node:assert/strict";
import test from "node:test";
import { canReceivePayment, invoiceDay, invoiceStatus, monthlyReceipts } from "../app/lib/invoiceAccounting.ts";

const invoice = { status: "sent", due_date: "2026-12-31", total: 100, paid_amount: 0 };

test("a partial invoice becomes overdue at midnight in Jakarta and clears on settlement", () => {
  const due = invoiceDay(new Date("2026-12-31T16:59:59Z"));
  const late = invoiceDay(new Date("2026-12-31T17:00:00Z"));
  assert.equal(due, "2026-12-31");
  assert.equal(late, "2027-01-01");
  const partial = { ...invoice, paid_amount: 40 };
  assert.equal(invoiceStatus(invoice, due), "sent");
  assert.equal(invoiceStatus(partial, due), "partial");
  assert.equal(invoiceStatus(partial, late), "overdue");
  assert.equal(invoiceStatus({ ...partial, paid_amount: 100 }, late), "paid");
  assert.equal(invoiceStatus({ ...invoice, status: "overdue" }, due), "unpaid");
});

test("drafts and cancellations stay inactive even after their due date", () => {
  for (const status of ["draft", "cancelled"]) {
    assert.equal(invoiceStatus({ ...invoice, status }, "2027-01-01"), status);
    assert.equal(canReceivePayment(status), false);
  }
  assert.equal(canReceivePayment("paid"), false);
  assert.equal(canReceivePayment("overdue"), true);
});

test("receipts use payment dates across year boundaries without inventing legacy dates", () => {
  const rows = [
    { status: "paid", paid_amount: 100, invoice_payments: [] },
    { status: "paid", invoice_payments: [
      { amount: 40, paid_at: "2026-12-31" },
      { amount: 60, paid_at: "2027-01-01" },
    ] },
    { status: "partial", invoice_payments: [
      { amount: 5, paid_at: "2026-07-31" },
      { amount: 9, paid_at: "2026-08-01" },
      { amount: 12, paid_at: "2027-01-12" },
    ] },
  ];
  assert.deepEqual(monthlyReceipts(rows, "2027-01-10"), {
    months: ["Aug", "Sep", "Oct", "Nov", "Dec", "Jan"],
    received: [9, 0, 0, 0, 40, 60],
  });
});
