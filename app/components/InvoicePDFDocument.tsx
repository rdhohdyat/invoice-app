import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Image as PDFImage,
} from "@react-pdf/renderer";
import type { InvoiceLanguage } from "../lib/invoiceLabels";
import { dateLabel, ink, invoicePrintDetails, money, tableWidths } from "../lib/invoicePrint";

export interface InvoicePDFData {
  number: string;
  projectName?: string;
  language?: InvoiceLanguage;
  status: string;
  date: string;
  dueDate: string;
  companyName: string;
  companyEmail: string;
  companyPhone: string;
  clientName: string;
  clientEmail: string;
  clientAddress: string;
  items: {
    description: string;
    quantity: number;
    price: number;
  }[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paidAmount?: number;
  payments?: {
    amount: number;
    paidAt: string;
    method?: string | null;
    note?: string | null;
  }[];
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  qrisImageUrl?: string | null;
  notes: string;
}

const styles = StyleSheet.create({
  page: {
    paddingHorizontal: 38, paddingTop: 40, paddingBottom: 64,
    fontFamily: "Helvetica", fontSize: 10.5, color: ink.text, backgroundColor: "#ffffff",
  },
  split: { flexDirection: "row", justifyContent: "space-between" },
  left: { width: "48%" },
  right: { width: "47%" },
  logo: { width: 92, height: 30, objectFit: "contain", marginBottom: 8 },
  title: { fontSize: 29, fontWeight: "bold", letterSpacing: 0.5 },
  number: { fontSize: 11, marginTop: 4, textAlign: "right", color: ink.muted },
  status: {
    fontSize: 9, fontWeight: "bold", paddingVertical: 4, paddingHorizontal: 8,
    borderRadius: 3, marginTop: 9,
  },
  details: {
    marginTop: 20, borderTopWidth: 1, borderColor: ink.rule,
    paddingTop: 19, marginBottom: 23,
  },
  label: { color: ink.muted, fontSize: 9, fontWeight: "bold", marginBottom: 6 },
  name: { fontSize: 13, fontWeight: "bold", marginBottom: 4 },
  secondary: { color: ink.muted, fontSize: 10, lineHeight: 1.45 },
  metaValue: { width: "62%", fontWeight: "bold", textAlign: "right", lineHeight: "14.5pt" },
  tableHead: {
    flexDirection: "row", paddingHorizontal: 10, paddingVertical: 9,
    color: "#ffffff", backgroundColor: ink.header, fontWeight: "bold", fontSize: 9.5,
  },
  row: {
    flexDirection: "row", borderBottomWidth: 0.6, borderColor: ink.rule,
    paddingHorizontal: 10, paddingVertical: 10,
  },
  description: { width: `${tableWidths.description}%`, paddingRight: 6, lineHeight: "14pt" },
  qty: { width: `${tableWidths.quantity}%`, textAlign: "center" },
  amount: { width: `${tableWidths.amount}%`, paddingLeft: 5, textAlign: "right" },
  bold: { fontWeight: "bold" },
  settlement: { paddingTop: 21, paddingBottom: 22 },
  summaryRow: { paddingHorizontal: 10, paddingBottom: 8 },
  total: {
    backgroundColor: ink.tint, color: ink.accent, fontWeight: "bold",
    padding: 10, marginTop: 3, alignItems: "center",
  },
  totalAmount: { fontSize: 15, textAlign: "right", maxWidth: "64%" },
  qris: { width: 99, height: 99, objectFit: "contain" },
  section: { borderTopWidth: 0.8, borderColor: ink.rule, paddingVertical: 14 },
  footer: {
    position: "absolute", bottom: 28, left: 38, right: 38, paddingTop: 10,
    borderTopWidth: 0.8, borderColor: ink.rule, color: ink.muted, fontSize: 9,
  },
});

const cells = [styles.description, styles.qty, styles.amount, [styles.amount, styles.bold]];

function wrapLongWords(word: string) {
  return word.length > 20 ? word.match(/.{1,16}/gu) || [word] : [word];
}

// Keep normal rows intact, but allow page breaks for unusually long descriptions.
function maySpanPages(description: string) {
  return description.length > 750 || description.split("\n").length > 40;
}

export const InvoicePDFDocument: React.FC<{ data: InvoicePDFData }> = ({ data }) => {
  const print = invoicePrintDetails(data);
  const { labels, hasBank } = print;
  return (
    <Document title={`${labels.title} ${data.number}`} language={data.language || "id"}>
      <Page size="A4" style={styles.page}>
        <View style={styles.split}>
          <View style={styles.left}>
            <PDFImage src="/logo-light.png" style={styles.logo} />
            {data.companyEmail && <Text style={styles.secondary}>{data.companyEmail}</Text>}
            {data.companyPhone && <Text style={styles.secondary}>{data.companyPhone}</Text>}
          </View>
          <View style={[styles.right, { alignItems: "flex-end" }]}>
            <Text style={styles.title}>{labels.title}</Text>
            <Text style={styles.number}>{data.number}</Text>
            <Text style={[styles.status, print.statusStyle]}>{print.status}</Text>
          </View>
        </View>

        <View style={[styles.split, styles.details]}>
          <View style={styles.left}>
            <Text style={styles.label}>{labels.billTo}</Text>
            <Text style={styles.name}>{print.client}</Text>
            {print.contacts.map((line, i) => <Text style={styles.secondary} key={i}>{line}</Text>)}
          </View>
          <View style={styles.right}>
            {print.metadata.map(([label, value]) => (
              <View style={[styles.split, { marginBottom: 6 }]} key={label}>
                <Text style={styles.secondary}>{label}</Text>
                <Text style={styles.metaValue} hyphenationCallback={wrapLongWords}>{value}</Text>
              </View>
            ))}
          </View>
        </View>

        <View>
          <View style={styles.tableHead} fixed>
            {print.columns.map((label, i) => <Text key={label} style={cells[i]}>{label}</Text>)}
          </View>
          {print.items.map((row, index) => (
            <View key={index} style={styles.row} wrap={maySpanPages(row[0])}>
              {row.map((value, i) => (
                <Text key={i} style={cells[i]} hyphenationCallback={wrapLongWords}>{value}</Text>
              ))}
            </View>
          ))}
        </View>

        <View style={[styles.split, styles.settlement]} wrap={false}>
          <View style={[styles.left, styles.split]}>
            {hasBank && (
              <View style={{ width: data.qrisImageUrl ? "55%" : "100%" }}>
                <Text style={styles.label}>{labels.paymentInfo}</Text>
                <Text style={styles.secondary}>{data.bankName}</Text>
                <Text style={[styles.bold, { fontSize: 12, marginVertical: 3 }]}>{data.accountNumber}</Text>
                <Text style={styles.secondary}>{data.accountHolder}</Text>
              </View>
            )}
            {data.qrisImageUrl && (
              <View>
                <Text style={styles.label}>{labels.scanQris}</Text>
                <PDFImage src={data.qrisImageUrl} style={styles.qris} />
              </View>
            )}
          </View>
          <View style={styles.right}>
            {print.summary.map(([label, value]) => (
              <View style={[styles.split, styles.summaryRow]} key={label}>
                <Text style={{ color: ink.muted }}>{label}</Text>
                <Text>{value}</Text>
              </View>
            ))}
            <View style={[styles.split, styles.total]}>
              <Text>{print.totalLabel}</Text>
              <Text style={styles.totalAmount}>{print.total}</Text>
            </View>
          </View>
        </View>

        {Boolean(data.payments?.length) && (
          <View style={styles.section}>
            <Text style={styles.label} minPresenceAhead={18}>{labels.paymentHistory}</Text>
            {data.payments?.map((payment, index) => (
              <View key={index} style={[styles.split, { paddingVertical: 3 }]} wrap={false}>
                <Text style={[styles.secondary, { width: "72%" }]}>
                  {dateLabel(payment.paidAt, data.language === "en")}
                  {payment.note ? ` · ${payment.note}` : ""}
                  {payment.method ? ` (${payment.method})` : ""}
                </Text>
                <Text style={styles.bold}>{money(payment.amount)}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.section, { paddingBottom: 0 }]}>
          <Text style={styles.label} minPresenceAhead={22}>{labels.notes}</Text>
          <Text style={styles.secondary}>{data.notes || labels.defaultNotes}</Text>
        </View>

        <View style={[styles.split, styles.footer]} fixed>
          <Text>{data.number}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
};
