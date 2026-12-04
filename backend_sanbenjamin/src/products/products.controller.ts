import {
    Body,
    Controller,
    Delete,
    Get,
    Header,
    Param,
    ParseIntPipe,
    Post,
    Put,
    Query,
    UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { ProductDto } from "./dto/product.dto";
import { ProductsService } from "./products.service";
import { ProductActionDto } from "./dto/product-action.dto";

@ApiTags("products")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("products")
export class ProductsController {
    constructor(private readonly products: ProductsService) {}
    @Get() findAll() {
        return this.products.findAll();
    }
    @Get("export-stock.xlsx")
    @Header(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    @Header(
        "Content-Disposition",
        'attachment; filename="stock-productos.xlsx"',
    )
    exportStock() {
        return this.products.exportStock();
    }
    @Get(":id") findOne(@Param("id", ParseIntPipe) id: number) {
        return this.products.findOne(id);
    }
    @Post() create(@Body() dto: ProductDto) {
        return this.products.create(dto);
    }
    @Put(":id") update(
        @Param("id", ParseIntPipe) id: number,
        @Body() dto: ProductDto,
    ) {
        return this.products.update(id, dto);
    }
    @Post(":id/approve-price") approvePrice(
        @Param("id", ParseIntPipe) id: number,
        @Query("salePrice") salePrice: string,
    ) {
        return this.products.approvePrice(id, Number(salePrice));
    }
    @Post(":id/regularize-shortage") regularizeShortage(
        @Param("id", ParseIntPipe) id: number,
        @Body() dto: ProductActionDto,
    ) {
        return this.products.regularizeShortage(id, dto);
    }
    @Delete(":id") remove(@Param("id", ParseIntPipe) id: number) {
        return this.products.remove(id);
    }
}
