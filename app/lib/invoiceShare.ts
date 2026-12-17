"use client";

import type { InvoicePDFData } from "@/app/components/InvoicePDFDocument";
import { getInvoiceLabels, getLocalizedStatusLabel } from "@/app/lib/invoiceLabels";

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

function getStatusBadgeColors(status: string): { bg: string; text: string } {
  switch (status.toLowerCase()) {
    case "paid":
      return { bg: "#e8fdf4", text: "#00824d" };
    case "unpaid":
      return { bg: "#fef3c7", text: "#b45309" };
    case "partial":
      return { bg: "#ede9fe", text: "#6d28d9" };
    case "sent":
      return { bg: "#e0f2fe", text: "#0369a1" };
    case "overdue":
      return { bg: "#fee2e2", text: "#b91c1c" };
    case "cancelled":
      return { bg: "#f3f4f6", text: "#6b7280" };
    default:
      return { bg: "#f3f4f6", text: "#4b5563" };
  }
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

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = (text || "-").split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  return lines.length > 0 ? lines : ["-"];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function renderInvoiceToPngBlob(data: InvoicePDFData): Promise<Blob> {
  const width = 720;
  const pad = 44;
  const contentWidth = width - pad * 2;
  const scale = 2;

  const [logoImg, qrisImg] = await Promise.all([
    loadImageForCanvas("/logo-light.png"),
    data.qrisImageUrl ? loadImageForCanvas(data.qrisImageUrl) : Promise.resolve(null),
  ]);

  const measureCanvas = document.createElement("canvas");
  const mctx = measureCanvas.getContext("2d");
  if (!mctx) throw new Error("Canvas tidak didukung oleh browser.");

  const sans = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const mono = '"IBM Plex Mono", ui-monospace, monospace';
  const labels = getInvoiceLabels(data.language);

  // Pre-wrap multiline sections to compute exact height
  mctx.font = `400 12px ${sans}`;
  const clientAddrLines = wrapText(mctx, data.clientAddress || "-", 210);
  const clientEmailLines = wrapText(mctx, data.clientEmail || "-", 210);

  mctx.font = `400 12.5px ${sans}`;
  const itemRows = data.items.map((item) => ({
    item,
    descLines: wrapText(mctx, item.description || "-", 290),
  }));

  mctx.font = `400 12px ${sans}`;
  const hasBank = Boolean(data.bankName && data.accountNumber && data.accountHolder);
  const hasPayment = hasBank || Boolean(qrisImg);
  const notesMaxWidth = hasPayment ? 290 : contentWidth;
  const notesLines = wrapText(mctx, data.notes || labels.defaultNotes, notesMaxWidth);

  // Calculate layout Y positions
  let y = pad;

  // Header
  const leftHeaderHeight =
    (logoImg ? 34 : 22) + (data.companyEmail ? 16 : 0) + (data.companyPhone ? 16 : 0);
  const rightHeaderHeight = 28 + 18 + (data.projectName ? 18 : 0) + 26;
  y += Math.max(leftHeaderHeight, rightHeaderHeight) + 28;

  // Bill To & Dates
  const billToHeight = 16 + 18 + clientEmailLines.length * 16 + clientAddrLines.length * 16;
  const datesHeight = 38;
  y += Math.max(billToHeight, datesHeight) + 20;

  // Divider + Table header
  y += 28;

  // Item rows
  for (const row of itemRows) {
    const rowH = Math.max(30, row.descLines.length * 17 + 14);
    y += rowH;
  }

  // Summary
  const paidAmount = Number(data.paidAmount) || 0;
  const balanceDue = Math.max(0, data.total - paidAmount);
  y += 22;
  y += 22 * 3; // Subtotal, Discount, Tax
  y += 34; // TOTAL row
  if (paidAmount > 0) {
    y += 22 + 24; // Paid + Balance Due rows
  }
  y += 24;

  // Footer
  let paymentColH = 0;
  if (hasBank) paymentColH += 16 + 17 * 3;
  if (qrisImg) {
    const qrisScale = Math.min(108 / qrisImg.width, 128 / qrisImg.height, 1);
    const qrisDrawH = Math.round(qrisImg.height * qrisScale);
    paymentColH += (hasBank ? 14 : 0) + 16 + qrisDrawH + 10;
  }
  const notesColH = 16 + notesLines.length * 17;
  y += 18 + Math.max(paymentColH, notesColH) + pad;

  const totalHeight = Math.ceil(y);
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak didukung oleh browser.");

  ctx.scale(scale, scale);

  // White background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, totalHeight);

  // Top accent bar
  ctx.fillStyle = "#01cb78";
  ctx.fillRect(0, 0, width, 4);

  // Draw Header
  let hyLeft = pad;
  if (logoImg) {
    const logoH = 26;
    const logoW = Math.round((logoImg.width / logoImg.height) * logoH);
    ctx.drawImage(logoImg, pad, hyLeft, logoW, logoH);
    hyLeft += logoH + 8;
  } else {
    ctx.fillStyle = "#00824d";
    ctx.font = `700 18px ${sans}`;
    ctx.fillText(data.companyName || "FIM", pad, hyLeft + 18);
    hyLeft += 28;
  }

  ctx.fillStyle = "#4b6358";
  ctx.font = `400 11.5px ${sans}`;
  if (data.companyEmail) {
    ctx.fillText(data.companyEmail, pad, hyLeft + 11);
    hyLeft += 16;
  }
  if (data.companyPhone) {
    ctx.fillText(data.companyPhone, pad, hyLeft + 11);
    hyLeft += 16;
  }

  // Right header
  let hyRight = pad;
  ctx.textAlign = "right";
  ctx.fillStyle = "#0a1d16";
  ctx.font = `700 22px ${sans}`;
  ctx.fillText(labels.title, width - pad, hyRight + 20);
  hyRight += 26;

  ctx.fillStyle = "#4b6358";
  ctx.font = `500 12px ${mono}`;
  ctx.fillText(data.number, width - pad, hyRight + 12);
  hyRight += 18;

  if (data.projectName) {
    ctx.fillStyle = "#132920";
    ctx.font = `500 12px ${sans}`;
    ctx.fillText(`${labels.project}: ${data.projectName}`, width - pad, hyRight + 12);
    hyRight += 18;
  }

  const badgeText = getLocalizedStatusLabel(data.status, data.language).toUpperCase();
  const badgeColors = getStatusBadgeColors(data.status);
  ctx.font = `700 10px ${sans}`;
  const badgeW = ctx.measureText(badgeText).width + 18;
  const badgeH = 20;
  ctx.fillStyle = badgeColors.bg;
  drawRoundedRect(ctx, width - pad - badgeW, hyRight + 4, badgeW, badgeH, 10);
  ctx.fill();
  ctx.fillStyle = badgeColors.text;
  ctx.textAlign = "center";
  ctx.fillText(badgeText, width - pad - badgeW / 2, hyRight + 17.5);
  ctx.textAlign = "left";

  let curY = pad + Math.max(leftHeaderHeight, rightHeaderHeight) + 28;

  // Bill To & Dates (3 columns)
  const col2X = pad + 240;
  const col3X = pad + 440;

  ctx.fillStyle = "#5c7369";
  ctx.font = `700 10px ${sans}`;
  ctx.fillText(labels.billTo.toUpperCase(), pad, curY);
  ctx.fillText(labels.invoiceDate.toUpperCase(), col2X, curY);
  ctx.fillText(labels.dueDate.toUpperCase(), col3X, curY);

  curY += 16;
  ctx.fillStyle = "#132920";
  ctx.font = `700 13px ${sans}`;
  ctx.fillText(data.clientName || labels.unspecifiedClient, pad, curY);

  ctx.font = `600 13px ${sans}`;
  ctx.fillText(data.date || "-", col2X, curY);
  ctx.fillText(data.dueDate || "-", col3X, curY);

  let billY = curY + 17;
  ctx.fillStyle = "#4b6358";
  ctx.font = `400 12px ${sans}`;
  for (const line of clientEmailLines) {
    ctx.fillText(line, pad, billY);
    billY += 16;
  }
  for (const line of clientAddrLines) {
    ctx.fillText(line, pad, billY);
    billY += 16;
  }

  curY = Math.max(billY + 12, curY + 34);

  // Horizontal divider
  ctx.strokeStyle = "#e5ede9";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, curY);
  ctx.lineTo(width - pad, curY);
  ctx.stroke();
  curY += 22;

  // Table header
  const qtyCenterX = pad + 355;
  const priceRightX = pad + 500;
  const totalRightX = width - pad;

  ctx.fillStyle = "#4b6358";
  ctx.font = `700 11px ${sans}`;
  ctx.fillText(labels.description, pad, curY);
  ctx.textAlign = "center";
  ctx.fillText(labels.qty, qtyCenterX, curY);
  ctx.textAlign = "right";
  ctx.fillText(labels.price, priceRightX, curY);
  ctx.fillText(labels.total, totalRightX, curY);
  ctx.textAlign = "left";

  curY += 8;
  ctx.strokeStyle = "#d4e0da";
  ctx.beginPath();
  ctx.moveTo(pad, curY);
  ctx.lineTo(width - pad, curY);
  ctx.stroke();

  // Table rows
  for (const row of itemRows) {
    const rowTop = curY + 17;
    ctx.fillStyle = "#223930";
    ctx.font = `400 12.5px ${sans}`;
    row.descLines.forEach((line, idx) => {
      ctx.fillText(line, pad, rowTop + idx * 17);
    });

    ctx.fillStyle = "#4b6358";
    ctx.textAlign = "center";
    ctx.fillText(String(row.item.quantity), qtyCenterX, rowTop);

    ctx.textAlign = "right";
    ctx.fillText(`Rp ${row.item.price.toLocaleString("id-ID")}`, priceRightX, rowTop);

    ctx.fillStyle = "#0a1d16";
    ctx.font = `600 12.5px ${sans}`;
    ctx.fillText(
      `Rp ${(row.item.quantity * row.item.price).toLocaleString("id-ID")}`,
      totalRightX,
      rowTop
    );
    ctx.textAlign = "left";

    const rowH = Math.max(30, row.descLines.length * 17 + 14);
    curY += rowH;
    ctx.strokeStyle = "#f2f6f4";
    ctx.beginPath();
    ctx.moveTo(pad, curY);
    ctx.lineTo(width - pad, curY);
    ctx.stroke();
  }

  // Summary block
  curY += 22;
  const sumLabelX = width - pad - 220;
  const summaryItems = [
    { label: labels.subtotal, value: `Rp ${data.subtotal.toLocaleString("id-ID")}` },
    { label: labels.discount, value: `Rp ${data.discount.toLocaleString("id-ID")}` },
    { label: labels.tax, value: `Rp ${data.tax.toLocaleString("id-ID")}` },
  ];

  for (const row of summaryItems) {
    ctx.fillStyle = "#4b6358";
    ctx.font = `400 12px ${sans}`;
    ctx.fillText(row.label, sumLabelX, curY);
    ctx.fillStyle = "#223930";
    ctx.textAlign = "right";
    ctx.fillText(row.value, totalRightX, curY);
    ctx.textAlign = "left";
    curY += 22;
  }

  ctx.strokeStyle = "#e5ede9";
  ctx.beginPath();
  ctx.moveTo(sumLabelX, curY - 8);
  ctx.lineTo(totalRightX, curY - 8);
  ctx.stroke();

  curY += 10;
  ctx.fillStyle = "#0a1d16";
  ctx.font = `700 14px ${sans}`;
  ctx.fillText(labels.grandTotal, sumLabelX, curY);
  ctx.fillStyle = "#00824d";
  ctx.textAlign = "right";
  ctx.fillText(`Rp ${data.total.toLocaleString("id-ID")}`, totalRightX, curY);
  ctx.textAlign = "left";

  if (paidAmount > 0) {
    curY += 22;
    ctx.fillStyle = "#4b6358";
    ctx.font = `400 12px ${sans}`;
    ctx.fillText(labels.paid, sumLabelX, curY);
    ctx.fillStyle = "#223930";
    ctx.textAlign = "right";
    ctx.fillText(`- Rp ${paidAmount.toLocaleString("id-ID")}`, totalRightX, curY);
    ctx.textAlign = "left";

    curY += 24;
    ctx.fillStyle = "#0a1d16";
    ctx.font = `700 13px ${sans}`;
    ctx.fillText(labels.balanceDue, sumLabelX, curY);
    ctx.fillStyle = balanceDue > 0 ? "#b45309" : "#00824d";
    ctx.textAlign = "right";
    ctx.fillText(`Rp ${balanceDue.toLocaleString("id-ID")}`, totalRightX, curY);
    ctx.textAlign = "left";
  }

  curY += 24;

  // Dashed footer divider
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "#d4e0da";
  ctx.beginPath();
  ctx.moveTo(pad, curY);
  ctx.lineTo(width - pad, curY);
  ctx.stroke();
  ctx.restore();

  curY += 18;

  // Footer columns
  let payY = curY;
  if (hasPayment) {
    if (hasBank) {
      ctx.fillStyle = "#5c7369";
      ctx.font = `700 10px ${sans}`;
      ctx.fillText(labels.paymentInfo.toUpperCase(), pad, payY);
      payY += 16;

      ctx.fillStyle = "#223930";
      ctx.font = `400 12px ${sans}`;
      ctx.fillText(data.bankName, pad, payY);
      payY += 17;
      ctx.fillText(data.accountNumber, pad, payY);
      payY += 17;
      ctx.fillText(data.accountHolder, pad, payY);
      payY += 17;
    }

    if (qrisImg) {
      if (hasBank) payY += 8;
      ctx.fillStyle = "#5c7369";
      ctx.font = `700 10px ${sans}`;
      ctx.fillText(labels.scanQris.toUpperCase(), pad, payY);
      payY += 10;

      const qrisScale = Math.min(108 / qrisImg.width, 128 / qrisImg.height, 1);
      const qrisW = Math.round(qrisImg.width * qrisScale);
      const qrisH = Math.round(qrisImg.height * qrisScale);

      ctx.strokeStyle = "#e5ede9";
      drawRoundedRect(ctx, pad, payY, qrisW + 10, qrisH + 10, 6);
      ctx.stroke();
      ctx.drawImage(qrisImg, pad + 5, payY + 5, qrisW, qrisH);
    }
  }

  const notesX = hasPayment ? pad + 330 : pad;
  let noteY = curY;
  ctx.fillStyle = "#5c7369";
  ctx.font = `700 10px ${sans}`;
  ctx.fillText(labels.notes.toUpperCase(), notesX, noteY);
  noteY += 16;

  ctx.fillStyle = "#4b6358";
  ctx.font = `400 12px ${sans}`;
  for (const line of notesLines) {
    ctx.fillText(line, notesX, noteY);
    noteY += 17;
  }

  return await new Promise<Blob>((resolve, reject) => {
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
