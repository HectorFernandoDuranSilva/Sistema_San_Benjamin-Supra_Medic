import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { SaleDto } from "./dto/sale.dto";
import { AuditService } from "../audit/audit.service";
@Injectable()
export class SalesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly audit: AuditService,
    ) {}
    findAll() {
        return this.prisma.sale.findMany({
            include: {
                customer: true,
                user: true,
                items: { include: { product: true } },
            },
            orderBy: { createdAt: "desc" },
        });
    }
    async cancel(id: number, userId: number) {
        return this.prisma.$transaction(async (tx) => {
            const sale = await tx.sale.findUnique({
                where: { id },
                include: { items: true },
            });
            if (!sale) throw new BadRequestException("Venta no encontrada");
            if (sale.status === "CANCELLED")
                throw new BadRequestException("La venta ya está anulada");
            if (!sale.stockPending)
                for (const item of sale.items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { stock: { increment: item.quantity } },
                    });
                    await tx.inventoryMovement.create({
                        data: {
                            type: "IN",
                            quantity: item.quantity,
                            reference: `Anulación ${sale.number}`,
                            productId: item.productId,
                        },
                    });
                }
            const result = await tx.sale.update({
                where: { id },
                data: { status: "CANCELLED", cancelReason: "Anulación manual" },
            });
            await this.audit.record(
                "CANCEL",
                "sale",
                id,
                `Venta ${sale.number}`,
                userId,
            );
            return result;
        });
    }
    async closeStockPending(id: number, userId: number) {
        const sale = await this.prisma.sale.findUnique({ where: { id } });
        if (!sale || sale.status === "CANCELLED")
            throw new BadRequestException("Venta no editable");
        if (!sale.stockPending)
            throw new BadRequestException("La venta no tiene stock pendiente");
        const result = await this.prisma.sale.update({
            where: { id },
            data: { stockPending: false },
        });
        await this.audit.record(
            "CLOSE_STOCK_PENDING",
            "sale",
            id,
            `Venta ${sale.number}`,
            userId,
        );
        return result;
    }
    async convertToInvoice(id: number, userId: number) {
        const sale = await this.prisma.sale.findUnique({ where: { id } });
        if (!sale || sale.status === "CANCELLED")
            throw new BadRequestException("Venta no editable");
        if (sale.documentType !== "DELIVERY_NOTE")
            throw new BadRequestException("El documento ya es una factura");
        const result = await this.prisma.sale.update({
            where: { id },
            data: { documentType: "INVOICE" },
        });
        await this.audit.record(
            "CONVERT_TO_INVOICE",
            "sale",
            id,
            `Venta ${sale.number}`,
            userId,
        );
        return result;
    }
    async update(id: number, dto: SaleDto, userId: number) {
        return this.prisma.$transaction(async (tx) => {
            const old = await tx.sale.findUnique({
                where: { id },
                include: { items: true },
            });
            if (!old || old.status === "CANCELLED")
                throw new BadRequestException("Venta no editable");
            if (!old.stockPending)
                for (const item of old.items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { stock: { increment: item.quantity } },
                    });
                    await tx.inventoryMovement.create({
                        data: {
                            type: "IN",
                            quantity: item.quantity,
                            reference: `Edición ${old.number}`,
                            productId: item.productId,
                        },
                    });
                }
            let total = 0;
            const items = [];
            for (const item of dto.items) {
                const product = await tx.product.findUnique({
                    where: { id: item.productId },
                });
                if (
                    !product ||
                    (!(dto.stockPending ?? old.stockPending) &&
                        Number(product.stock) < item.quantity)
                )
                    throw new BadRequestException("Stock insuficiente");
                const subtotal = item.quantity * item.unitPrice;
                total += subtotal;
                items.push({ ...item, subtotal });
            }
            await tx.saleItem.deleteMany({ where: { saleId: id } });
            const result = await tx.sale.update({
                where: { id },
                data: {
                    total,
                    customerId: dto.customerId,
                    documentType: dto.documentType ?? old.documentType,
                    commercialName: dto.commercialName ?? old.commercialName,
                    invoiceNumber: dto.invoiceNumber ?? old.invoiceNumber,
                    stockPending: dto.stockPending ?? old.stockPending,
                    items: { create: items },
                },
                include: { items: true },
            });
            if (!(dto.stockPending ?? old.stockPending))
                for (const item of items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { stock: { decrement: item.quantity } },
                    });
                    await tx.inventoryMovement.create({
                        data: {
                            type: "OUT",
                            quantity: item.quantity,
                            reference: `Edición ${old.number}`,
                            productId: item.productId,
                        },
                    });
                }
            await this.audit.record(
                "UPDATE",
                "sale",
                id,
                `Venta ${old.number}`,
                userId,
            );
            return result;
        });
    }
    async create(dto: SaleDto, userId: number) {
        if (!dto.items.length)
            throw new BadRequestException("La venta debe tener productos");
        const sale = await this.prisma.$transaction(async (tx) => {
            let total = 0;
            const items = [] as {
                productId: number;
                quantity: number;
                unitPrice: number;
                subtotal: number;
            }[];
            for (const item of dto.items) {
                const product = await tx.product.findUnique({
                    where: { id: item.productId },
                });
                if (!product || !product.active)
                    throw new BadRequestException(
                        `Producto ${item.productId} no encontrado`,
                    );
                if (!dto.stockPending && Number(product.stock) < item.quantity)
                    throw new BadRequestException(
                        `Stock insuficiente para ${product.name}`,
                    );
                const subtotal = item.quantity * item.unitPrice;
                total += subtotal;
                items.push({ ...item, subtotal });
            }
            const number = `V-${Date.now()}`;
            const sale = await tx.sale.create({
                data: {
                    number,
                    total,
                    userId,
                    customerId: dto.customerId,
                    documentType: dto.documentType ?? "INVOICE",
                    commercialName: dto.commercialName ?? "San Benjamin",
                    invoiceNumber: dto.invoiceNumber,
                    stockPending: dto.stockPending ?? false,
                    items: { create: items },
                },
                include: { items: true },
            });
            if (!dto.stockPending)
                for (const item of items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { stock: { decrement: item.quantity } },
                    });
                    await tx.inventoryMovement.create({
                        data: {
                            type: "OUT",
                            quantity: item.quantity,
                            reference: `Venta ${number}`,
                            productId: item.productId,
                        },
                    });
                }
            return sale;
        });
        await this.audit.record(
            "CREATE",
            "sale",
            sale.id,
            `Venta ${sale.number}`,
            userId,
        );
        return sale;
    }
}
