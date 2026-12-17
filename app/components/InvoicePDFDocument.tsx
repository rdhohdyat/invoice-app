import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Image,
} from "@react-pdf/renderer";

export interface InvoicePDFData {
  number: string;
  projectName?: string;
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
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  qrisImageUrl?: string | null;
  notes: string;
}

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: "#132920",
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  headerBrandContainer: {
    flexDirection: "column",
    alignItems: "flex-start",
  },
  headerLogo: {
    width: 86,
    height: 28,
    marginBottom: 6,
    objectFit: "contain",
  },
  brandTitle: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#00824d",
    marginBottom: 4,
  },
  companyText: {
    fontSize: 9,
    color: "#4b6358",
    lineHeight: 1.4,
  },
  invoiceTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#0a1d16",
    textAlign: "right",
    letterSpacing: 1,
  },
  invoiceNumber: {
    fontSize: 10,
    color: "#4b6358",
    textAlign: "right",
    marginTop: 2,
  },
  statusBadge: {
    marginTop: 6,
    alignSelf: "flex-end",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    fontSize: 8,
    fontWeight: "bold",
  },
  grid3: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#e5ede9",
    paddingBottom: 16,
    marginBottom: 20,
  },
  col: {
    width: "30%",
  },
  label: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#5c7369",
    textTransform: "uppercase",
    marginBottom: 4,
  },
  valueBold: {
    fontSize: 10,
    fontWeight: "bold",
    color: "#132920",
  },
  valueText: {
    fontSize: 9,
    color: "#4b6358",
    marginTop: 2,
  },
  table: {
    width: "100%",
    marginBottom: 20,
  },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#d4e0da",
    paddingBottom: 6,
    marginBottom: 6,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#f2f6f4",
    paddingVertical: 6,
  },
  thDesc: { width: "50%", fontSize: 9, color: "#4b6358", fontWeight: "bold" },
  thQty: { width: "15%", fontSize: 9, color: "#4b6358", fontWeight: "bold", textAlign: "center" },
  thPrice: { width: "17.5%", fontSize: 9, color: "#4b6358", fontWeight: "bold", textAlign: "right" },
  thTotal: { width: "17.5%", fontSize: 9, color: "#4b6358", fontWeight: "bold", textAlign: "right" },

  tdDesc: { width: "50%", fontSize: 9.5, color: "#223930" },
  tdQty: { width: "15%", fontSize: 9.5, color: "#4b6358", textAlign: "center" },
  tdPrice: { width: "17.5%", fontSize: 9.5, color: "#4b6358", textAlign: "right" },
  tdTotal: { width: "17.5%", fontSize: 9.5, color: "#0a1d16", fontWeight: "bold", textAlign: "right" },

  summarySection: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 24,
  },
  summaryBox: {
    width: 200,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
  },
  summaryLabel: {
    fontSize: 9,
    color: "#4b6358",
  },
  summaryValue: {
    fontSize: 9,
    color: "#223930",
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#e5ede9",
    paddingTop: 6,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#0a1d16",
  },
  totalValue: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#00824d",
  },
  footerGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopStyle: "dashed",
    borderTopColor: "#d4e0da",
    paddingTop: 16,
  },
  qrisBox: {
    marginTop: 10,
  },
  qrisImage: {
    maxWidth: 115,
    maxHeight: 140,
    objectFit: "contain",
  },
});

function getStatusBadgeColors(status: string): { backgroundColor: string; color: string } {
  switch (status.toLowerCase()) {
    case "paid":
      return { backgroundColor: "#e8fdf4", color: "#00824d" };
    case "unpaid":
      return { backgroundColor: "#fef3c7", color: "#b45309" };
    case "sent":
      return { backgroundColor: "#e0f2fe", color: "#0369a1" };
    case "overdue":
      return { backgroundColor: "#fee2e2", color: "#b91c1c" };
    case "cancelled":
      return { backgroundColor: "#f3f4f6", color: "#6b7280" };
    default:
      return { backgroundColor: "#f3f4f6", color: "#4b5563" };
  }
}

export const InvoicePDFDocument: React.FC<{ data: InvoicePDFData }> = ({ data }) => {
  const badgeColors = getStatusBadgeColors(data.status);
  return (
  <Document>
    <Page size="A4" style={styles.page}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerBrandContainer}>
          <Image src="/logo-light.png" style={styles.headerLogo} />
          <View>
            {data.companyEmail ? <Text style={styles.companyText}>{data.companyEmail}</Text> : null}
            {data.companyPhone ? <Text style={styles.companyText}>{data.companyPhone}</Text> : null}
          </View>
        </View>
        <View>
          <Text style={styles.invoiceTitle}>INVOICE</Text>
          <Text style={styles.invoiceNumber}>{data.number}</Text>
          {data.projectName ? (
            <Text style={[styles.invoiceNumber, { marginTop: 3, color: "#132920" }]}>
              Project: {data.projectName}
            </Text>
          ) : null}
          <View style={[styles.statusBadge, { backgroundColor: badgeColors.backgroundColor, color: badgeColors.color }]}>
            <Text>{data.status.toUpperCase()}</Text>
          </View>
        </View>
      </View>

      {/* Bill To & Dates */}
      <View style={styles.grid3}>
        <View style={styles.col}>
          <Text style={styles.label}>Bill To</Text>
          <Text style={styles.valueBold}>{data.clientName}</Text>
          <Text style={styles.valueText}>{data.clientEmail}</Text>
          <Text style={styles.valueText}>{data.clientAddress}</Text>
        </View>
        <View style={styles.col}>
          <Text style={styles.label}>Invoice Date</Text>
          <Text style={styles.valueBold}>{data.date}</Text>
        </View>
        <View style={styles.col}>
          <Text style={styles.label}>Due Date</Text>
          <Text style={styles.valueBold}>{data.dueDate}</Text>
        </View>
      </View>

      {/* Items Table */}
      <View style={styles.table}>
        <View style={styles.tableHeader}>
          <Text style={styles.thDesc}>Description</Text>
          <Text style={styles.thQty}>Qty</Text>
          <Text style={styles.thPrice}>Price</Text>
          <Text style={styles.thTotal}>Total</Text>
        </View>
        {data.items.map((item, idx) => (
          <View key={idx} style={styles.tableRow}>
            <Text style={styles.tdDesc}>{item.description}</Text>
            <Text style={styles.tdQty}>{item.quantity}</Text>
            <Text style={styles.tdPrice}>Rp {item.price.toLocaleString("id-ID")}</Text>
            <Text style={styles.tdTotal}>
              Rp {(item.quantity * item.price).toLocaleString("id-ID")}
            </Text>
          </View>
        ))}
      </View>

      {/* Summary */}
      <View style={styles.summarySection}>
        <View style={styles.summaryBox}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryValue}>Rp {data.subtotal.toLocaleString("id-ID")}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Discount</Text>
            <Text style={styles.summaryValue}>Rp {data.discount.toLocaleString("id-ID")}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Tax</Text>
            <Text style={styles.summaryValue}>Rp {data.tax.toLocaleString("id-ID")}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>TOTAL</Text>
            <Text style={styles.totalValue}>Rp {data.total.toLocaleString("id-ID")}</Text>
          </View>
        </View>
      </View>

      {/* Footer Info */}
      <View style={styles.footerGrid}>
        {Boolean((data.bankName && data.accountNumber && data.accountHolder) || data.qrisImageUrl) && (
          <View style={{ width: "48%" }}>
            {Boolean(data.bankName && data.accountNumber && data.accountHolder) && (
              <View>
                <Text style={styles.label}>Payment Information</Text>
                <Text style={styles.valueText}>{data.bankName}</Text>
                <Text style={styles.valueText}>{data.accountNumber}</Text>
                <Text style={styles.valueText}>{data.accountHolder}</Text>
              </View>
            )}
            {data.qrisImageUrl ? (
              <View style={data.bankName && data.accountNumber && data.accountHolder ? styles.qrisBox : undefined}>
                <Text style={styles.label}>Scan QRIS</Text>
                <Image src={data.qrisImageUrl} style={styles.qrisImage} />
              </View>
            ) : null}
          </View>
        )}
        <View
          style={{
            width:
              (data.bankName && data.accountNumber && data.accountHolder) || data.qrisImageUrl
                ? "48%"
                : "100%",
          }}
        >
          <Text style={styles.label}>Notes</Text>
          <Text style={styles.valueText}>{data.notes}</Text>
        </View>
      </View>
    </Page>
  </Document>
  );
};
