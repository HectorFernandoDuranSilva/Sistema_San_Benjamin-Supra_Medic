import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { QuotationDto } from "./dto/quotation.dto";
import { AuditService } from "../audit/audit.service";
import PDFDocument from "pdfkit";

@Injectable()
export class QuotationsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly audit: AuditService,
    ) {}
    findAll() {
        return this.prisma.quotation.findMany({
            include: { customer: true, items: { include: { product: true } } },
            orderBy: { createdAt: "desc" },
        });
    }
    async create(dto: QuotationDto) {
        if (!dto.items.length)
            throw new BadRequestException("La cotización debe tener productos");
        let total = 0;
        const items = dto.items.map((item) => {
            const subtotal = item.quantity * item.unitPrice;
            total += subtotal;
            return { ...item, subtotal };
        });
        const quotation = await this.prisma.quotation.create({
            data: {
                number: `COT-${Date.now()}`,
                total,
                customerId: dto.customerId,
                commercialName: dto.commercialName ?? "San Benjamin",
                items: { create: items },
            },
            include: { items: true },
        });
        await this.audit.record(
            "CREATE",
            "quotation",
            quotation.id,
            `Cotización ${quotation.number}`,
        );
        return quotation;
    }
    async update(id: number, dto: QuotationDto) {
        if (!dto.items.length)
            throw new BadRequestException("La cotización debe tener productos");
        const current = await this.prisma.quotation.findUnique({
            where: { id },
        });
        if (
            !current ||
            current.status === "CONVERTED" ||
            current.status === "CANCELLED"
        )
            throw new BadRequestException("La cotización no es editable");
        let total = 0;
        const items = dto.items.map((item) => {
            const subtotal = item.quantity * item.unitPrice;
            total += subtotal;
            return { ...item, subtotal };
        });
        const quotation = await this.prisma.$transaction(async (tx) => {
            await tx.quotationItem.deleteMany({ where: { quotationId: id } });
            return tx.quotation.update({
                where: { id },
                data: {
                    customerId: dto.customerId,
                    commercialName:
                        dto.commercialName ?? current.commercialName,
                    total,
                    items: { create: items },
                },
                include: { items: true },
            });
        });
        await this.audit.record(
            "UPDATE",
            "quotation",
            id,
            `Cotización ${current.number}`,
        );
        return quotation;
    }
    async cancel(id: number) {
        const quotation = await this.prisma.quotation.findUnique({
            where: { id },
        });
        if (!quotation)
            throw new BadRequestException("Cotización no encontrada");
        if (quotation.status !== "DRAFT")
            throw new BadRequestException(
                "Solo se puede anular una cotización en borrador",
            );
        const result = await this.prisma.quotation.update({
            where: { id },
            data: { status: "CANCELLED" },
        });
        await this.audit.record(
            "CANCEL",
            "quotation",
            id,
            `Cotización ${quotation.number}`,
        );
        return result;
    }
    async convert(id: number, userId: number) {
        const result = await this.prisma.$transaction(async (tx) => {
            const quotation = await tx.quotation.findUnique({
                where: { id },
                include: { items: true },
            });
            if (!quotation)
                throw new BadRequestException("Cotización no encontrada");
            if (quotation.status !== "DRAFT")
                throw new BadRequestException(
                    "Solo se puede convertir una cotización en borrador",
                );
            for (const item of quotation.items) {
                const product = await tx.product.findUnique({
                    where: { id: item.productId },
                });
                if (!product || Number(product.stock) < Number(item.quantity))
                    throw new BadRequestException(
                        `Stock insuficiente para ${item.productId}`,
                    );
            }
            const number = `V-${Date.now()}`;
            const sale = await tx.sale.create({
                data: {
                    number,
                    total: quotation.total,
                    customerId: quotation.customerId,
                    commercialName: quotation.commercialName,
                    userId,
                    items: {
                        create: quotation.items.map((item) => ({
                            productId: item.productId,
                            quantity: item.quantity,
                            unitPrice: item.unitPrice,
                            subtotal: item.subtotal,
                        })),
                    },
                },
            });
            for (const item of quotation.items) {
                await tx.product.update({
                    where: { id: item.productId },
                    data: { stock: { decrement: item.quantity } },
                });
                await tx.inventoryMovement.create({
                    data: {
                        type: "OUT",
                        quantity: item.quantity,
                        reference: `Cotización ${quotation.number}`,
                        productId: item.productId,
                    },
                });
            }
            await tx.quotation.update({
                where: { id },
                data: { status: "CONVERTED" },
            });
            return sale;
        });
        await this.audit.record(
            "CONVERT",
            "quotation",
            id,
            `Cotización convertida en venta ${result.number}`,
            userId,
        );
        return result;
    }
    async pdf(id: number) {
        const quotation = await this.prisma.quotation.findUnique({
            where: { id },
            include: { customer: true, items: { include: { product: true } } },
        });
        if (!quotation)
            throw new BadRequestException("Cotización no encontrada");
        return new Promise<Buffer>((resolve) => {
            const doc = new PDFDocument({ size: "LETTER", margin: 42 });
            const chunks: Buffer[] = [];
            doc.on("data", (chunk) => chunks.push(chunk));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            doc.fillColor("#0b2b39")
                .font("Helvetica-Bold")
                .fontSize(18)
                .text("COTIZACIÓN", { align: "center" })
                .moveDown();
            doc.fontSize(10)
                .fillColor("#000")
                .text(`Número: ${quotation.number}`)
                .text(
                    `Fecha: ${quotation.createdAt.toLocaleDateString("es-BO")}`,
                )
                .text(`Nombre comercial: ${quotation.commercialName}`)
                .text(`Cliente: ${quotation.customer?.name ?? "Sin cliente"}`)
                .moveDown();
            quotation.items.forEach((item) =>
                doc.text(
                    `${item.product.code} | ${item.product.name} | ${item.quantity} x Bs ${Number(item.unitPrice).toFixed(2)} = Bs ${Number(item.subtotal).toFixed(2)}`,
                ),
            );
            doc.moveDown()
                .font("Helvetica-Bold")
                .fontSize(13)
                .text(
                    `TOTAL COTIZADO: Bs ${Number(quotation.total).toFixed(2)}`,
                    { align: "right" },
                );
            doc.end();
        });
    }
    async word(id: number) {
        const quotation = await this.prisma.quotation.findUnique({
            where: { id },
            include: { customer: true, items: { include: { product: true } } },
        });
        if (!quotation)
            throw new BadRequestException("Cotización no encontrada");
        const rows = quotation.items
            .map(
                (item) =>
                    `<tr><td>${item.product.code}</td><td>${item.product.name}</td><td>${item.quantity}</td><td>${Number(item.unitPrice).toFixed(2)}</td><td>${Number(item.subtotal).toFixed(2)}</td></tr>`,
            )
            .join("");
        return Buffer.from(
            `<!doctype html><html><head><meta charset="utf-8"><title>${quotation.number}</title></head><body><h1>Cotización ${quotation.number}</h1><p>Nombre comercial: ${quotation.commercialName}</p><p>Cliente: ${quotation.customer?.name ?? "Sin cliente"}</p><table border="1" cellpadding="6"><tr><th>Código</th><th>Producto</th><th>Cantidad</th><th>Precio</th><th>Total</th></tr>${rows}</table><h2>Total cotizado: Bs ${Number(quotation.total).toFixed(2)}</h2></body></html>`,
            "utf8",
        );
    }
}
