import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { SavedReportDto } from "./dto/saved-report.dto";

@Injectable()
export class ReportsService {
    constructor(private readonly prisma: PrismaService) {}

    savedReports(userId: number) {
        return this.prisma.savedReport.findMany({
            where: { userId },
            orderBy: { updatedAt: "desc" },
        });
    }
    createSavedReport(dto: SavedReportDto, userId: number) {
        return this.prisma.savedReport.create({
            data: {
                name: dto.name,
                reportType: dto.reportType,
                filters: JSON.stringify(dto.filters ?? {}),
                userId,
            },
        });
    }
    async updateSavedReport(id: number, dto: SavedReportDto, userId: number) {
        const report = await this.prisma.savedReport.findFirst({
            where: { id, userId },
        });
        if (!report) throw new Error("Reporte guardado no encontrado");
        return this.prisma.savedReport.update({
            where: { id },
            data: {
                name: dto.name,
                reportType: dto.reportType,
                filters: JSON.stringify(dto.filters ?? {}),
            },
        });
    }
    async deleteSavedReport(id: number, userId: number) {
        const report = await this.prisma.savedReport.findFirst({
            where: { id, userId },
        });
        if (!report) throw new Error("Reporte guardado no encontrado");
        return this.prisma.savedReport.delete({ where: { id } });
    }

    async summary() {
        const [
            products,
            categories,
            customers,
            suppliers,
            sales,
            purchases,
            lowStock,
            expenses,
        ] = await Promise.all([
            this.prisma.product.count({ where: { active: true } }),
            this.prisma.category.count({ where: { active: true } }),
            this.prisma.customer.count({ where: { active: true } }),
            this.prisma.supplier.count({ where: { active: true } }),
            this.prisma.sale.aggregate({
                _sum: { total: true },
                _count: { id: true },
                where: { status: "ACTIVE" },
            }),
            this.prisma.purchase.aggregate({
                _sum: { total: true },
                _count: { id: true },
                where: { status: "ACTIVE" },
            }),
            this.prisma.product.count({
                where: { active: true, stock: { lte: 0 } },
            }),
            this.prisma.operationalExpense.aggregate({
                _sum: { amount: true },
            }),
        ]);
        return {
            products,
            categories,
            customers,
            suppliers,
            sales: { count: sales._count.id, total: sales._sum.total ?? 0 },
            purchases: {
                count: purchases._count.id,
                total: purchases._sum.total ?? 0,
            },
            expenses: expenses._sum.amount ?? 0,
            lowStock,
        };
    }

    async monthly(year: number, month: number) {
        const start = new Date(Date.UTC(year, month - 1, 1));
        const end = new Date(Date.UTC(year, month, 1));
        const [sales, purchases, expenses] = await Promise.all([
            this.prisma.sale.aggregate({
                _sum: { total: true },
                where: { status: "ACTIVE", createdAt: { gte: start, lt: end } },
            }),
            this.prisma.purchase.aggregate({
                _sum: { total: true },
                where: { status: "ACTIVE", createdAt: { gte: start, lt: end } },
            }),
            this.prisma.operationalExpense.aggregate({
                _sum: { amount: true },
                where: { expenseDate: { gte: start, lt: end } },
            }),
        ]);
        const salesTotal = Number(sales._sum.total ?? 0),
            purchasesTotal = Number(purchases._sum.total ?? 0),
            expensesTotal = Number(expenses._sum.amount ?? 0);
        return {
            year,
            month,
            sales: salesTotal,
            purchases: purchasesTotal,
            expenses: expensesTotal,
            result: salesTotal - purchasesTotal - expensesTotal,
        };
    }

    async salesRows() {
        const sales = await this.prisma.sale.findMany({
            include: {
                customer: true,
                user: true,
                items: { include: { product: true } },
            },
            orderBy: { createdAt: "desc" },
        });
        return sales.flatMap((sale) =>
            sale.items.map((item) => ({
                number: sale.number,
                date: sale.createdAt.toISOString().slice(0, 10),
                customer: sale.customer?.name ?? "General",
                user: sale.user.name,
                product: item.product.name,
                quantity: Number(item.quantity),
                unitPrice: Number(item.unitPrice),
                subtotal: Number(item.subtotal),
            })),
        );
    }

    async productsSoldRows() {
        const items = await this.prisma.saleItem.findMany({
            where: { sale: { status: "ACTIVE" } },
            include: { product: { include: { category: true } }, sale: true },
            orderBy: { sale: { createdAt: "desc" } },
        });
        const grouped = new Map<
            number,
            {
                code: string;
                product: string;
                category: string;
                quantity: number;
                total: number;
            }
        >();
        for (const item of items) {
            const current = grouped.get(item.productId) ?? {
                code: item.product.code,
                product: item.product.name,
                category: item.product.category.name,
                quantity: 0,
                total: 0,
            };
            current.quantity += Number(item.quantity);
            current.total += Number(item.subtotal);
            grouped.set(item.productId, current);
        }
        return [...grouped.values()].sort((a, b) => b.quantity - a.quantity);
    }

    async productsSoldExcel() {
        const rows = await this.productsSoldRows();
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Productos vendidos");
        sheet.columns = [
            { header: "Código", key: "code" },
            { header: "Producto", key: "product" },
            { header: "Categoría", key: "category" },
            { header: "Cantidad vendida", key: "quantity" },
            { header: "Total", key: "total" },
        ];
        sheet.addRows(rows);
        sheet.getRow(1).font = { bold: true };
        sheet.columns.forEach((column) => {
            column.width = 24;
        });
        return Buffer.from(await workbook.xlsx.writeBuffer());
    }

    async productsSoldPdf() {
        const rows = await this.productsSoldRows();
        return this.pdfFromLines(
            "Productos vendidos - San Benjamin",
            rows.map(
                (row) =>
                    `${row.code} | ${row.product} | ${row.category} | Cantidad: ${row.quantity} | Bs ${row.total.toFixed(2)}`,
            ),
        );
    }

    async salesCsv() {
        const rows = await this.salesRows();
        const header =
            "Numero,Fecha,Cliente,Usuario,Producto,Cantidad,Precio unitario,Subtotal";
        const escape = (value: unknown) =>
            `"${String(value).replaceAll('"', '""')}"`;
        return Buffer.from(
            [
                header,
                ...rows.map((row) => Object.values(row).map(escape).join(",")),
            ].join("\n"),
            "utf8",
        );
    }

    async salesExcel() {
        const rows = await this.salesRows();
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Ventas");
        sheet.columns = [
            { header: "Número", key: "number" },
            { header: "Fecha", key: "date" },
            { header: "Cliente", key: "customer" },
            { header: "Usuario", key: "user" },
            { header: "Producto", key: "product" },
            { header: "Cantidad", key: "quantity" },
            { header: "Precio unitario", key: "unitPrice" },
            { header: "Subtotal", key: "subtotal" },
        ];
        sheet.addRows(rows);
        sheet.getRow(1).font = { bold: true };
        sheet.columns.forEach((column) => {
            column.width = 18;
        });
        return Buffer.from(await workbook.xlsx.writeBuffer());
    }

    async salesPdf() {
        const rows = await this.salesRows();
        return new Promise<Buffer>((resolve) => {
            const doc = new PDFDocument({ margin: 40 });
            const chunks: Buffer[] = [];
            doc.on("data", (chunk) => chunks.push(chunk));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            doc.fontSize(18)
                .text("Reporte de ventas - San Benjamin", { align: "center" })
                .moveDown();
            doc.fontSize(9)
                .text(`Generado: ${new Date().toLocaleString("es-BO")}`)
                .moveDown();
            rows.forEach((row) =>
                doc.text(
                    `${row.number} | ${row.date} | ${row.product} | Cant.: ${row.quantity} | Subtotal: ${row.subtotal.toFixed(2)}`,
                ),
            );
            if (!rows.length) doc.text("No existen ventas registradas.");
            doc.end();
        });
    }

    async documents() {
        const [sales, purchases] = await Promise.all([
            this.prisma.sale.findMany({
                include: { customer: true, user: true },
                orderBy: { createdAt: "desc" },
            }),
            this.prisma.purchase.findMany({
                include: { supplier: true, user: true },
                orderBy: { createdAt: "desc" },
            }),
        ]);
        return [
            ...sales.map((sale) => ({
                id: sale.id,
                number: sale.number,
                kind: "sale",
                documentType: sale.documentType,
                commercialName: sale.commercialName,
                invoiceNumber: sale.invoiceNumber,
                stockPending: sale.stockPending,
                date: sale.createdAt,
                person: sale.customer?.name ?? "Sin cliente",
                document: sale.customer?.document ?? null,
                total: Number(sale.total),
                status: sale.status,
                user: sale.user.name,
            })),
            ...purchases.map((purchase) => ({
                id: purchase.id,
                number: purchase.number,
                kind: "purchase",
                documentType: purchase.documentType,
                commercialName: purchase.commercialName,
                invoiceNumber: purchase.invoiceNumber,
                stockPending: purchase.stockPending,
                date: purchase.createdAt,
                person: purchase.supplier?.name ?? "Sin proveedor",
                document: purchase.supplier?.document ?? null,
                total: Number(purchase.total),
                status: purchase.status,
                user: purchase.user.name,
            })),
        ].sort(
            (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
        );
    }

    async inventoryRows() {
        const products = await this.prisma.product.findMany({
            where: { active: true },
            include: { category: true },
            orderBy: { code: "asc" },
        });
        return products.map((product) => ({
            code: product.code,
            product: product.name,
            category: product.category.name,
            stock: Number(product.stock),
            minimum: Number(product.minStock),
            status:
                Number(product.stock) <= Number(product.minStock)
                    ? "Stock bajo"
                    : "Disponible",
        }));
    }

    async kardexRows() {
        const movements = await this.prisma.inventoryMovement.findMany({
            include: { product: true, lot: true },
            orderBy: { createdAt: "desc" },
        });
        return movements.map((movement) => ({
            date: movement.createdAt,
            product: movement.product.name,
            code: movement.product.code,
            lot: movement.lot?.code ?? null,
            type: movement.type,
            quantity: Number(movement.quantity),
            reference: movement.reference ?? null,
        }));
    }

    async purchasesRows() {
        const purchases = await this.prisma.purchase.findMany({
            include: {
                supplier: true,
                user: true,
                items: { include: { product: true } },
            },
            orderBy: { createdAt: "desc" },
        });
        return purchases.flatMap((purchase) =>
            purchase.items.map((item) => ({
                number: purchase.number,
                date: purchase.createdAt.toISOString().slice(0, 10),
                supplier: purchase.supplier?.name ?? "General",
                user: purchase.user.name,
                product: item.product.name,
                quantity: Number(item.quantity),
                unitCost: Number(item.unitCost),
                subtotal: Number(item.subtotal),
            })),
        );
    }

    async stockLowPdf() {
        const rows = (await this.inventoryRows()).filter(
            (row) => row.status === "Stock bajo",
        );
        return this.pdfFromLines(
            "Reporte de stock bajo - San Benjamin",
            rows.map(
                (row) =>
                    `${row.code} | ${row.product} | Stock: ${row.stock} | Mínimo: ${row.minimum}`,
            ),
        );
    }

    async inventoryPdf() {
        const rows = await this.inventoryRows();
        return this.pdfFromLines(
            "Reporte de inventario - San Benjamin",
            rows.map(
                (row) =>
                    `${row.code} | ${row.product} | ${row.category} | Stock: ${row.stock} | Mínimo: ${row.minimum} | ${row.status}`,
            ),
        );
    }

    async monthlyPdf(year: number, month: number) {
        const report = await this.monthly(year, month);
        return this.pdfFromLines(`Balance mensual - ${month}/${year}`, [
            `Ventas: Bs ${report.sales.toFixed(2)}`,
            `Compras: Bs ${report.purchases.toFixed(2)}`,
            `Gastos operativos: Bs ${report.expenses.toFixed(2)}`,
            `Resultado: Bs ${report.result.toFixed(2)}`,
        ]);
    }

    async monthlyExcel(year: number, month: number) {
        const report = await this.monthly(year, month);
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Balance mensual");
        sheet.columns = [
            { header: "Año", key: "year" },
            { header: "Mes", key: "month" },
            { header: "Ventas", key: "sales" },
            { header: "Compras", key: "purchases" },
            { header: "Gastos operativos", key: "expenses" },
            { header: "Resultado", key: "result" },
        ];
        sheet.addRow(report);
        sheet.getRow(1).font = { bold: true };
        sheet.columns.forEach((column) => {
            column.width = 22;
        });
        return Buffer.from(await workbook.xlsx.writeBuffer());
    }

    async documentsPdf() {
        const rows = await this.documents();
        return this.pdfFromLines(
            "Reporte de documentos - San Benjamin",
            rows.map(
                (row) =>
                    `${row.number} | ${row.kind === "sale" ? "Venta" : "Compra"} | ${row.person} | Bs ${row.total.toFixed(2)} | ${row.status}`,
            ),
        );
    }

    async documentsExcel() {
        const rows = await this.documents();
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Documentos");
        sheet.columns = [
            { header: "Número", key: "number" },
            { header: "Tipo", key: "kind" },
            { header: "Documento", key: "documentType" },
            { header: "Nombre comercial", key: "commercialName" },
            { header: "Factura", key: "invoiceNumber" },
            { header: "Persona", key: "person" },
            { header: "NIT/Documento", key: "document" },
            { header: "Total", key: "total" },
            { header: "Estado", key: "status" },
            { header: "Usuario", key: "user" },
        ];
        sheet.addRows(
            rows.map((row) => ({
                ...row,
                kind: row.kind === "sale" ? "Venta" : "Compra",
                date: new Date(row.date).toLocaleDateString("es-BO"),
            })),
        );
        sheet.getRow(1).font = { bold: true };
        sheet.columns.forEach((column) => {
            column.width = 20;
        });
        return Buffer.from(await workbook.xlsx.writeBuffer());
    }

    async inventoryExcel() {
        const rows = await this.inventoryRows();
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Inventario");
        sheet.columns = [
            { header: "Código", key: "code" },
            { header: "Producto", key: "product" },
            { header: "Categoría", key: "category" },
            { header: "Stock", key: "stock" },
            { header: "Mínimo", key: "minimum" },
            { header: "Estado", key: "status" },
        ];
        sheet.addRows(rows);
        sheet.getRow(1).font = { bold: true };
        sheet.columns.forEach((column) => {
            column.width = 22;
        });
        return Buffer.from(await workbook.xlsx.writeBuffer());
    }

    async kardexPdf() {
        const rows = await this.kardexRows();
        return this.pdfFromLines(
            "Kardex de inventario - San Benjamin",
            rows.map(
                (row) =>
                    `${new Date(row.date).toLocaleDateString("es-BO")} | ${row.code} - ${row.product} | ${row.type} | ${row.quantity} | ${row.reference ?? "-"}`,
            ),
        );
    }

    private pdfFromLines(title: string, lines: string[]) {
        return new Promise<Buffer>((resolve) => {
            const doc = new PDFDocument({ margin: 40 });
            const chunks: Buffer[] = [];
            doc.on("data", (chunk) => chunks.push(chunk));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            doc.fontSize(18).text(title, { align: "center" }).moveDown();
            doc.fontSize(9)
                .text(`Generado: ${new Date().toLocaleString("es-BO")}`)
                .moveDown();
            if (!lines.length) doc.text("No existen registros para mostrar.");
            else lines.forEach((line) => doc.fontSize(9).text(line));
            doc.end();
        });
    }
}
