"use client";

import type { InvoicePDFData } from "@/app/components/InvoicePDFDocument";
import { ink, invoicePrintDetails, tableWidths } from "./invoicePrint";

export type WhatsAppShareResult = "native-shared" | "wa-clipboard" | "wa-downloaded" | "cancelled";

export function buildPaymentShareText(data: InvoicePDFData): string {
  const paidAmount = Number(data.paidAmount) || 0;
  const remaining = Math.max(0, data.total - paidAmount);

  const lines: string[] =
    paidAmount > 0 && remaining > 0
      ? [
          `Sisa Pembayaran: Rp ${remaining.toLocaleString("id-ID")}`,
          `(Total Rp ${data.total.toLocaleString("id-ID")}, sudah dibayar Rp ${paidAmount.toLocaleString("id-ID")})`,
        ]
      : [`Total Pembayaran: Rp ${data.total.toLocaleString("id-ID")}`];

  const bank = data.bankName?.trim();
  const accNum = data.accountNumber?.trim();
  const accHolder = data.accountHolder?.trim();

  if (bank) lines.push(`Bank: ${bank}`);
  if (accNum) lines.push(`No. Rekening: ${accNum}`);
  if (accHolder) lines.push(`a.n. ${accHolder}`);

  if ((!bank || !accNum || !accHolder) && data.qrisImageUrl) {
    lines.push("Pembayaran dapat dilakukan melalui QRIS pada gambar invoice terlampir.");
  }

  return lines.join("\n");
}

export function normalizeWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export async function copyPaymentText(data: InvoicePDFData): Promise<void> {
  const text = buildPaymentShareText(data);
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
}

export async function copyInvoiceImageBlob(blob: Blob): Promise<boolean> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
    return false;
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

export function downloadInvoicePng(blob: Blob, invoiceNumber: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Invoice-${invoiceNumber}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function loadImageForCanvas(src: string): Promise<HTMLImageElement | null> {
  try {
    if (src.startsWith("data:")) {
      return await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Image load failed"));
        img.src = src;
      });
    }
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = objectUrl;
      });
      return img;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const char of word) {
        if (ctx.measureText(line + char).width > width) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function renderInvoiceToPngBlob(data: InvoicePDFData): Promise<Blob> {
  const [logo, qr] = await Promise.all([
    loadImageForCanvas("/logo-light.png"),
    data.qrisImageUrl ? loadImageForCanvas(data.qrisImageUrl) : null,
  ]);
  const print = invoicePrintDetails(data);
  const { labels, statusStyle } = print;
  const width = 595;
  const margin = 38;
  const right = width - margin;
  const contentWidth = right - margin;
  const summaryX = right - contentWidth * 0.47;
  const innerWidth = contentWidth - 20;
  const descriptionWidth = innerWidth * tableWidths.description / 100;
  const qtyWidth = innerWidth * tableWidths.quantity / 100;
  const qtyCenter = margin + 10 + descriptionWidth + qtyWidth / 2;
  const amountWidth = innerWidth * tableWidths.amount / 100;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak didukung oleh browser.");

  // Measure and paint with the same line breaks, including long addresses and account names.
  function layout(context: CanvasRenderingContext2D, paint: boolean) {
    function rect(x: number, y: number, w: number, h: number, color: string) {
      if (!paint) return;
      context.fillStyle = color;
      context.fillRect(x, y, w, h);
    }

    function text(
      value: string, x: number, y: number, maxWidth: number,
      size = 10.5, bold = false, color = ink.text, align: CanvasTextAlign = "left"
    ) {
      context.font = `${bold ? 700 : 400} ${size}px Arial, Helvetica, sans-serif`;
      context.textAlign = align;
      context.textBaseline = "alphabetic";
      context.fillStyle = color;
      for (const line of wrapText(context, value, maxWidth)) {
        if (paint) context.fillText(line, x, y + size);
        y += size * 1.4;
      }
      return y;
    }

    function label(value: string, x: number, y: number, w: number) {
      return text(value, x, y, w, 9, true, ink.muted) + 4;
    }

    let leftY = margin;
    if (logo) {
      if (paint) context.drawImage(logo, margin, leftY, 92, 30);
      leftY += 38;
    } else {
      leftY = text(data.companyName || "FIM", margin, leftY, 249, 18, true) + 6;
    }
    for (const line of [data.companyEmail, data.companyPhone]) {
      if (line) leftY = text(line, margin, leftY, 249, 10, false, ink.muted);
    }

    let rightY = text(labels.title, right, margin - 4, 244, 29, true, ink.text, "right");
    rightY = text(data.number, right, rightY, 244, 11, false, ink.muted, "right") + 7;
    context.font = "700 9px Arial, Helvetica, sans-serif";
    const statusWidth = context.measureText(print.status).width + 16;
    rect(right - statusWidth, rightY, statusWidth, 19, statusStyle.backgroundColor);
    text(print.status, right - 8, rightY + 3, statusWidth, 9, true, statusStyle.color, "right");

    let y = Math.max(leftY, rightY + 19) + 20;
    rect(margin, y, contentWidth, 1, ink.rule);
    y += 19;
    leftY = label(labels.billTo, margin, y, 249);
    leftY = text(print.client, margin, leftY, 249, 13, true) + 2;
    for (const line of print.contacts) {
      leftY = text(line, margin, leftY, 249, 10, false, ink.muted);
    }
    rightY = y;
    for (const [key, value] of print.metadata) {
      rightY = Math.max(
        text(key, summaryX, rightY, 90, 10, false, ink.muted),
        text(value, right, rightY, 151, 10.5, true, ink.text, "right")
      ) + 6;
    }

    y = Math.max(leftY, rightY) + 22;
    function tableRow(values: string[], header: boolean) {
      const size = header ? 9.5 : 10.5;
      const color = header ? "#ffffff" : ink.text;
      if (header) rect(margin, y, contentWidth, 30, ink.header);
      const top = y + (header ? 8 : 10);
      const bottom = Math.max(
        text(values[0], margin + 10, top, descriptionWidth - 6, size, header, color),
        text(values[1], qtyCenter, top, qtyWidth, size, header, color, "center"),
        text(values[2], right - 10 - amountWidth, top, amountWidth - 5, size, header, color, "right"),
        text(values[3], right - 10, top, amountWidth - 5, size, true, color, "right")
      );
      y = header ? y + 30 : bottom + 10;
      if (!header) rect(margin, y, contentWidth, 0.6, ink.rule);
    }
    tableRow(print.columns, true);
    for (const row of print.items) tableRow(row, false);

    y += 21;
    leftY = y;
    if (print.hasBank) {
      const bankWidth = qr ? 137 : 249;
      leftY = label(labels.paymentInfo, margin, y, bankWidth);
      leftY = text(data.bankName, margin, leftY, bankWidth, 10, false, ink.muted);
      leftY = text(data.accountNumber, margin, leftY + 2, bankWidth, 12, true);
      leftY = text(data.accountHolder, margin, leftY + 2, bankWidth, 10, false, ink.muted);
    }
    if (qr) {
      const x = print.hasBank ? margin + 150 : margin;
      const top = label(labels.scanQris, x, y, 99);
      const factor = 99 / Math.max(qr.width, qr.height);
      const w = qr.width * factor;
      const h = qr.height * factor;
      if (paint) context.drawImage(qr, x + (99 - w) / 2, top, w, h);
      leftY = Math.max(leftY, top + h);
    }

    rightY = y;
    for (const [key, value] of print.summary) {
      rightY = Math.max(
        text(key, summaryX + 10, rightY, 86, 10.5, false, ink.muted),
        text(value, right - 10, rightY, 135, 10.5, false, ink.text, "right")
      ) + 5;
    }
    rightY += 3;
    rect(summaryX, rightY, right - summaryX, 38, ink.tint);
    text(print.totalLabel, summaryX + 10, rightY + 12, 80, 10.5, true, ink.accent);
    context.font = "700 15px Arial, Helvetica, sans-serif";
    const size = Math.min(15, 15 * 141 / context.measureText(print.total).width);
    text(print.total, right - 10, rightY + 17 - size / 2, 144, size, true, ink.accent, "right");

    y = Math.max(leftY, rightY + 38) + 22;
    rect(margin, y, contentWidth, 0.8, ink.rule);
    y = label(labels.notes, margin, y + 14, contentWidth);
    return text(data.notes || labels.defaultNotes, margin, y, contentWidth, 10, false, ink.muted) + margin;
  }

  const height = Math.ceil(layout(ctx, false));
  // Reduce resolution only for tall invoices that exceed mobile canvas limits.
  const scale = Math.min(3, 16384 / height, Math.sqrt(16_000_000 / (width * height)));
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  layout(ctx, true);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Gagal membuat gambar PNG invoice."))),
      "image/png"
    );
  });
}

export async function shareInvoiceViaWhatsApp(
  data: InvoicePDFData,
  clientPhone?: string | null
): Promise<WhatsAppShareResult> {
  const text = buildPaymentShareText(data);
  const pngBlob = await renderInvoiceToPngBlob(data);
  const file = new File([pngBlob], `Invoice-${data.number}.png`, { type: "image/png" });

  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: `Invoice ${data.number}`,
        text,
        files: [file],
      });
      return "native-shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to desktop WA fallback if native share fails unexpectedly
    }
  }

  const copied = await copyInvoiceImageBlob(pngBlob);
  if (!copied) {
    downloadInvoicePng(pngBlob, data.number);
  }

  const normalizedPhone = normalizeWhatsAppPhone(clientPhone);
  const waBase = normalizedPhone ? `https://wa.me/${normalizedPhone}` : "https://wa.me/";
  const waUrl = `${waBase}?text=${encodeURIComponent(text)}`;
  window.open(waUrl, "_blank", "noopener,noreferrer");

  return copied ? "wa-clipboard" : "wa-downloaded";
}
