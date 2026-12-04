import { IsObject, IsOptional, IsString, MaxLength } from "class-validator";

export class SavedReportDto {
    @IsString() @MaxLength(120) name!: string;
    @IsString() @MaxLength(80) reportType!: string;
    @IsOptional() @IsObject() filters?: Record<string, unknown>;
}
