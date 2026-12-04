import {
    ConflictException,
    Injectable,
    NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { ProductDto } from "./dto/product.dto";
import { ProductActionDto } from "./dto/product-action.dto";
import ExcelJS from "exceljs";

@Injectable()
export class ProductsService {
    constructor(private readonly prisma: PrismaService) {}

    findAll() {
        return this.prisma.product.findMany({
            where: { active: true },
            include: { category: true },
            orderBy: { name: "asc" },
        });
    }

    async findOne(id: number) {
        const product = await this.prisma.product.findUnique({
            where: { id },
            include: { category: true },
        });
        if (!product) throw new NotFoundException("Producto no encontrado");
        return product;
    }

    async create(dto: ProductDto) {
        try {
            return await this.prisma.product.create({
                data: { ...dto, stock: 0 },
            });
        } catch (error) {
            if ((error as { code?: string }).code === "P2002")
                throw new ConflictException("El código ya existe");
            throw error;
        }
    }

    async update(id: number, dto: ProductDto) {
        await this.findOne(id);
        return this.prisma.product.update({ where: { id }, data: dto });
    }

    async remove(id: number) {
        await this.findOne(id);
        return this.prisma.product.update({
            where: { id },
            data: { active: false },
        });
    }

    async approvePrice(id: number, salePrice: number) {
        const product = await this.findOne(id);
        if (salePrice < 0)
            throw new ConflictException("El precio no puede ser negativo");
        return this.prisma.product.update({
            where: { id },
            data: { salePrice },
        });
    }
    async regularizeShortage(id: number, dto: ProductActionDto) {
        const product = await this.findOne(id);
        return this.prisma.$transaction(async (tx) => {
            const result = await tx.product.update({
                where: { id },
                data: { stock: { increment: dto.quantity } },
            });
            await tx.inventoryMovement.create({
                data: {
                    productId: id,
                    type: "IN",
                    quantity: dto.quantity,
                    reference: `Regularización de faltante ${product.code}`,
                },
            });
            return result;
        });
    }
    async exportStock() {
        const products = await this.prisma.product.findMany({
            where: { active: true },
            include: { category: true },
            orderBy: { code: "asc" },
        });
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Stock");
        sheet.columns = [
            { header: "Código", key: "code" },
            { header: "Producto", key: "name" },
            { header: "Categoría", key: "category" },
            { header: "Stock", key: "stock" },
            { header: "Mínimo", key: "minStock" },
            { header: "Precio venta", key: "salePrice" },
        ];
        sheet.addRows(
            products.map((p) => ({
                code: p.code,
                name: p.name,
                category: p.category.name,
                stock: Number(p.stock),
                minStock: Number(p.minStock),
                salePrice: Number(p.salePrice),
            })),
        );
        sheet.getRow(1).font = { bold: true };
        sheet.columns.forEach((column) => {
            column.width = 20;
        });
        return Buffer.from(await workbook.xlsx.writeBuffer());
    }
}
