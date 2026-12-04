import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AccountPaymentDto } from "./dto/account-payment.dto";
@Injectable()
export class CustomerHistoryService {
    constructor(private readonly prisma: PrismaService) {}
    async history(customerId: number) {
        const customer = await this.prisma.customer.findUnique({
            where: { id: customerId },
            include: {
                sales: {
                    include: { payments: true },
                    orderBy: { createdAt: "desc" },
                },
                accountPayments: {
                    where: { status: "ACTIVE" },
                    orderBy: { createdAt: "desc" },
                },
            },
        });
        if (!customer) throw new NotFoundException("Cliente no encontrado");
        const activeSales = customer.sales.filter(
            (sale) => sale.status === "ACTIVE",
        );
        const charged = activeSales.reduce(
            (sum, sale) => sum + Number(sale.total),
            0,
        );
        const paidSales = activeSales
            .flatMap((sale) =>
                sale.payments.filter((payment) => payment.status === "ACTIVE"),
            )
            .reduce((sum, payment) => sum + Number(payment.amount), 0);
        const accountPaid = customer.accountPayments.reduce(
            (sum, payment) => sum + Number(payment.amount),
            0,
        );
        return {
            customer: { id: customer.id, name: customer.name },
            sales: customer.sales,
            payments: customer.accountPayments,
            charged,
            paid: paidSales + accountPaid,
            balance: Math.max(0, charged - paidSales - accountPaid),
        };
    }
    listPayments() {
        return this.prisma.customerAccountPayment.findMany({
            include: { customer: true },
            orderBy: { createdAt: "desc" },
        });
    }
    async createPayment(dto: AccountPaymentDto) {
        const customer = await this.prisma.customer.findUnique({
            where: { id: dto.customerId },
        });
        if (!customer) throw new NotFoundException("Cliente no encontrado");
        return this.prisma.customerAccountPayment.create({ data: dto });
    }
    async cancelPayment(id: number, reason: string) {
        const payment = await this.prisma.customerAccountPayment.findUnique({
            where: { id },
        });
        if (!payment) throw new NotFoundException("Cobro no encontrado");
        if (payment.status === "CANCELLED")
            throw new BadRequestException("El cobro ya está anulado");
        return this.prisma.customerAccountPayment.update({
            where: { id },
            data: { status: "CANCELLED", cancelReason: reason },
        });
    }
    async settleCustomerAccount(customerId: number) {
        const result = await this.history(customerId);
        if (result.balance > 0)
            throw new BadRequestException(
                "La cuenta aún tiene saldo pendiente",
            );
        return { customer: result.customer, settled: true, balance: 0 };
    }
}
