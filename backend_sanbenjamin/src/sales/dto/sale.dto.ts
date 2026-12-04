import { Type } from "class-transformer";
import {
    IsArray,
    IsBoolean,
    IsEnum,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    Min,
    ValidateNested,
} from "class-validator";
export enum SaleDocumentType {
    INVOICE = "INVOICE",
    DELIVERY_NOTE = "DELIVERY_NOTE",
}
export class SaleItemDto {
    @Type(() => Number) @IsInt() productId!: number;
    @Type(() => Number) @IsNumber() @Min(0.001) quantity!: number;
    @Type(() => Number) @IsNumber() @Min(0) unitPrice!: number;
}
export class SaleDto {
    @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
    @IsOptional() @IsEnum(SaleDocumentType) documentType?: SaleDocumentType;
    @IsOptional() @IsString() commercialName?: string;
    @IsOptional() @IsString() invoiceNumber?: string;
    @IsOptional() @IsBoolean() stockPending?: boolean;
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => SaleItemDto)
    items!: SaleItemDto[];
}
