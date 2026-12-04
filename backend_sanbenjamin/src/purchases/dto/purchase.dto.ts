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
export enum PurchaseDocumentType {
    INVOICE = "INVOICE",
    DELIVERY_NOTE = "DELIVERY_NOTE",
}
export class PurchaseItemDto {
    @Type(() => Number) @IsInt() productId!: number;
    @Type(() => Number) @IsNumber() @Min(0.001) quantity!: number;
    @Type(() => Number) @IsNumber() @Min(0) unitCost!: number;
}
export class PurchaseDto {
    @IsOptional() @Type(() => Number) @IsInt() supplierId?: number;
    @IsOptional()
    @IsEnum(PurchaseDocumentType)
    documentType?: PurchaseDocumentType;
    @IsOptional() @IsString() commercialName?: string;
    @IsOptional() @IsString() invoiceNumber?: string;
    @IsOptional() @IsBoolean() stockPending?: boolean;
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => PurchaseItemDto)
    items!: PurchaseItemDto[];
}
