import { Type } from "class-transformer";
import {
    IsArray,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    Min,
    ValidateNested,
} from "class-validator";
export class QuotationItemDto {
    @Type(() => Number) @IsInt() productId!: number;
    @Type(() => Number) @IsNumber() @Min(0.001) quantity!: number;
    @Type(() => Number) @IsNumber() @Min(0) unitPrice!: number;
}
export class QuotationDto {
    @IsOptional() @Type(() => Number) @IsInt() customerId?: number;
    @IsOptional() @IsString() commercialName?: string;
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => QuotationItemDto)
    items!: QuotationItemDto[];
}
