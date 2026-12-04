import { Injectable, NotFoundException } from "@nestjs/common";
import PDFDocument from "pdfkit";
import fs from "node:fs";
import path from "node:path";
import { PrismaService } from "../prisma/prisma.service";

type ReceiptItem = {
    code: string;
    name: string;
    quantity: number;
    price: number;
    subtotal: number;
    unit?: string | null;
};
type ReceiptData = {
    title: string;
    number: string;
    date: Date;
    commercialName: string;
    invoice?: string | null;
    personLabel: string;
    person: string;
    document: string;
    phone: string;
    address: string;
    total: number;
    items: ReceiptItem[];
};

@Injectable()
export class DocumentsService {
    constructor(private readonly prisma: PrismaService) {}

    async saleReceipt(id: number) {
        const sale = await this.prisma.sale.findUnique({
            where: { id },
            include: { customer: true, items: { include: { product: true } } },
        });
        if (!sale) throw new NotFoundException("Venta no encontrada");
        return this.receipt({
            title:
                sale.documentType === "DELIVERY_NOTE"
                    ? "Nota de Entrega"
                    : "Factura",
            number: sale.number,
            date: sale.createdAt,
            commercialName: sale.commercialName,
            invoice: sale.invoiceNumber,
            personLabel: "Cliente",
            person: sale.customer?.name ?? "",
            document: sale.customer?.document ?? "",
            phone: sale.customer?.phone ?? "",
            address: sale.customer?.address ?? "",
            total: Number(sale.total),
            items: sale.items.map((item) => ({
                code: item.product.code,
                name: item.product.name,
                quantity: Number(item.quantity),
                price: Number(item.unitPrice),
                subtotal: Number(item.subtotal),
                unit: item.product.unit,
            })),
        });
    }

    async purchaseReceipt(id: number) {
        const purchase = await this.prisma.purchase.findUnique({
            where: { id },
            include: { supplier: true, items: { include: { product: true } } },
        });
        if (!purchase) throw new NotFoundException("Compra no encontrada");
        return this.receipt({
            title:
                purchase.documentType === "DELIVERY_NOTE"
                    ? "Nota de Entrega"
                    : "Factura",
            number: purchase.number,
            date: purchase.createdAt,
            commercialName: purchase.commercialName,
            invoice: purchase.invoiceNumber,
            personLabel: "Proveedor",
            person: purchase.supplier?.name ?? "",
            document: purchase.supplier?.document ?? "",
            phone: purchase.supplier?.phone ?? "",
            address: purchase.supplier?.address ?? "",
            total: Number(purchase.total),
            items: purchase.items.map((item) => ({
                code: item.product.code,
                name: item.product.name,
                quantity: Number(item.quantity),
                price: Number(item.unitCost),
                subtotal: Number(item.subtotal),
                unit: item.product.unit,
            })),
        });
    }

    private receipt(data: ReceiptData) {
        const supra = data.commercialName.toLowerCase().includes("supra");
        const color = supra ? "#31d1c9" : "#86bc25";
        const titleColor = supra ? "#087f92" : "#0b2b39";
        const logo = path.resolve(
            process.cwd(),
            "..",
            "public",
            "assets",
            "logos",
            supra ? "supra-medic.jpeg" : "san-benjamin.jpeg",
        );
        return new Promise<Buffer>((resolve) => {
            const doc = new PDFDocument({ size: "LETTER", margin: 34 });
            const chunks: Buffer[] = [];
            doc.on("data", (chunk) => chunks.push(chunk));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            const money = (value: number) =>
                value.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                });
            const qty = (value: number) =>
                value.toLocaleString("en-US", { maximumFractionDigits: 2 });
            const pageWidth =
                doc.page.width - doc.page.margins.left - doc.page.margins.right;
            const drawCell = (
                text: string,
                x: number,
                y: number,
                width: number,
                height: number,
                options: {
                    fill?: string;
                    align?: "left" | "center" | "right";
                    bold?: boolean;
                    size?: number;
                } = {},
            ) => {
                if (options.fill)
                    doc.rect(x, y, width, height).fillAndStroke(
                        options.fill,
                        "#000",
                    );
                else doc.rect(x, y, width, height).stroke("#000");
                doc.fillColor("#000")
                    .font(options.bold ? "Helvetica-Bold" : "Helvetica")
                    .fontSize(options.size ?? 8)
                    .text(text || "", x + 3, y + 3, {
                        width: width - 6,
                        height: height - 5,
                        align: options.align ?? "left",
                        ellipsis: true,
                    });
            };
            if (fs.existsSync(logo))
                doc.image(logo, doc.page.margins.left, 27, { fit: [86, 55] });
            doc.fillColor(titleColor)
                .font("Helvetica-Bold")
                .fontSize(15)
                .text(data.title, doc.page.margins.left + 92, 34, {
                    width: pageWidth - 92,
                    align: "center",
                });
            let y = 70;
            const labelX = doc.page.margins.left + pageWidth - 170;
            const valueX = labelX + 65;
            [
                ["Fecha", data.date.toLocaleDateString("es-BO")],
                ["Factura", data.invoice || "S/F"],
                ["NIT", data.document || ""],
                ["Orden", data.commercialName],
                ["Número", data.number],
            ].forEach(([label, value]) => {
                drawCell(String(label), labelX, y, 65, 18, {
                    bold: true,
                    align: "right",
                });
                drawCell(String(value), valueX, y, 105, 18, {
                    bold: true,
                    align: "center",
                });
                y += 18;
            });
            y += 10;
            drawCell(
                data.personLabel.toUpperCase(),
                doc.page.margins.left,
                y,
                90,
                19,
                { fill: color, bold: true, align: "center" },
            );
            doc.rect(doc.page.margins.left + 90, y, pageWidth - 90, 19).fill(
                color,
            );
            y += 19;
            [
                ["Cliente", data.person],
                ["Compañía", data.person],
                ["NIT", data.document],
                ["Contacto", ""],
                ["Teléfono", data.phone],
                ["Dirección", data.address],
            ].forEach(([label, value]) => {
                doc.fillColor("#000")
                    .font("Helvetica-Bold")
                    .fontSize(8)
                    .text(`${label} :`, doc.page.margins.left, y + 4, {
                        width: 60,
                        align: "right",
                    });
                doc.font("Helvetica-Bold").text(
                    String(value || ""),
                    doc.page.margins.left + 66,
                    y + 4,
                    { width: pageWidth - 66 },
                );
                y += 15;
            });
            y += 8;
            const widths = [
                58,
                pageWidth - 58 - 68 - 42 - 58 - 75,
                68,
                42,
                58,
                75,
            ];
            [
                "CÓDIGO",
                "DESCRIPCIÓN",
                "MEDIDA",
                "CANT",
                "PRECIO",
                "TOTAL",
            ].forEach((header, index) => {
                const x =
                    doc.page.margins.left +
                    widths.slice(0, index).reduce((a, b) => a + b, 0);
                drawCell(header, x, y, widths[index], 19, {
                    fill: color,
                    bold: true,
                    align: "center",
                    size: 8,
                });
            });
            y += 19;
            const rows = Math.max(data.items.length, 18);
            for (let i = 0; i < rows; i += 1) {
                const item = data.items[i];
                const values = item
                    ? [
                          item.code,
                          item.name,
                          item.unit || "",
                          qty(item.quantity),
                          money(item.price),
                          money(item.subtotal),
                      ]
                    : ["", "", "", "", "", ""];
                values.forEach((value, index) => {
                    const x =
                        doc.page.margins.left +
                        widths.slice(0, index).reduce((a, b) => a + b, 0);
                    drawCell(String(value), x, y, widths[index], 15, {
                        align:
                            index >= 3
                                ? "right"
                                : index === 2
                                  ? "center"
                                  : "left",
                        size: 7,
                    });
                });
                y += 15;
            }
            y += 8;
            const summaryX = doc.page.margins.left + pageWidth - 180;
            const sum = data.items.reduce(
                (total, item) => total + item.subtotal,
                0,
            );
            [
                ["Suma", sum],
                ["Descuento", 0],
                ["Subtotal", sum],
                ["IVA", 0],
                ["Total", data.total],
            ].forEach(([label, value]) => {
                drawCell(String(label), summaryX, y, 90, 18, {
                    bold: true,
                    align: "right",
                });
                drawCell(money(Number(value)), summaryX + 90, y, 90, 18, {
                    align: "right",
                    bold: label === "Total",
                });
                y += 18;
            });
            y += 10;
            doc.fillColor("#000")
                .font("Helvetica-Bold")
                .fontSize(7)
                .text(
                    "EL MATERIAL ENTREGADO SE ENCUENTRA CONFORME EN CANTIDAD Y ESTADO. CUALQUIER OBSERVACIÓN O RECLAMO DEBERÁ REALIZARSE EN UN PLAZO MÁXIMO DE 48 HORAS.",
                    doc.page.margins.left,
                    y,
                    { width: pageWidth },
                );
            y += 28;
            doc.fontSize(7).text(
                "El pago deberá efectuarse dentro de los 10 días calendarios posteriores a la fecha de emisión.",
                doc.page.margins.left,
                y,
                { width: pageWidth },
            );
            y += 44;
            const signatureWidth = pageWidth / 2;
            doc.moveTo(doc.page.margins.left + 25, y)
                .lineTo(doc.page.margins.left + signatureWidth - 25, y)
                .stroke("#000");
            doc.moveTo(doc.page.margins.left + signatureWidth + 25, y)
                .lineTo(doc.page.margins.left + pageWidth - 25, y)
                .stroke("#000");
            doc.fillColor(titleColor)
                .font("Helvetica-Bold")
                .fontSize(9)
                .text("Firma", doc.page.margins.left, y + 5, {
                    width: signatureWidth,
                    align: "center",
                })
                .text("Nombre", doc.page.margins.left + signatureWidth, y + 5, {
                    width: signatureWidth,
                    align: "center",
                });
            doc.end();
        });
    }
}
