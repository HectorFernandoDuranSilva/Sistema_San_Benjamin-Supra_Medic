import { Body, Controller, Delete, Get, Header, Param, ParseIntPipe, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ReportsService } from './reports.service';
import { SavedReportDto } from './dto/saved-report.dto';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get('saved') saved(@Request() request: { user: { id: number } }) { return this.reports.savedReports(request.user.id); }
  @Post('saved') createSaved(@Body() dto: SavedReportDto, @Request() request: { user: { id: number } }) { return this.reports.createSavedReport(dto, request.user.id); }
  @Put('saved/:id') updateSaved(@Param('id', ParseIntPipe) id: number, @Body() dto: SavedReportDto, @Request() request: { user: { id: number } }) { return this.reports.updateSavedReport(id, dto, request.user.id); }
  @Delete('saved/:id') deleteSaved(@Param('id', ParseIntPipe) id: number, @Request() request: { user: { id: number } }) { return this.reports.deleteSavedReport(id, request.user.id); }
  @Get('summary') summary() { return this.reports.summary(); }
  @Get('monthly') monthly(@Query('year') year = String(new Date().getFullYear()), @Query('month') month = String(new Date().getMonth() + 1)) { return this.reports.monthly(Number(year), Number(month)); }
  @Get('sales.csv') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="ventas.csv"') salesCsv() { return this.reports.salesCsv(); }
  @Get('sales.xlsx') @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') @Header('Content-Disposition', 'attachment; filename="ventas.xlsx"') salesExcel() { return this.reports.salesExcel(); }
  @Get('sales.pdf') @Header('Content-Type', 'application/pdf') @Header('Content-Disposition', 'attachment; filename="ventas.pdf"') salesPdf() { return this.reports.salesPdf(); }
  @Get('productos-vendidos') productsSold() { return this.reports.productsSoldRows(); }
  @Get('productos-vendidos.pdf') @Header('Content-Type', 'application/pdf') @Header('Content-Disposition', 'attachment; filename="productos-vendidos.pdf"') productsSoldPdf() { return this.reports.productsSoldPdf(); }
  @Get('productos-vendidos.xlsx') @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') @Header('Content-Disposition', 'attachment; filename="productos-vendidos.xlsx"') productsSoldExcel() { return this.reports.productsSoldExcel(); }
  @Get('documents') documents() { return this.reports.documents(); }
  @Get('documents.pdf') @Header('Content-Type', 'application/pdf') @Header('Content-Disposition', 'attachment; filename="documentos.pdf"') documentsPdf() { return this.reports.documentsPdf(); }
  @Get('documents.xlsx') @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') @Header('Content-Disposition', 'attachment; filename="documentos.xlsx"') documentsExcel() { return this.reports.documentsExcel(); }
  @Get('inventory') inventory() { return this.reports.inventoryRows(); }
  @Get('kardex') kardex() { return this.reports.kardexRows(); }
  @Get('kardex.pdf') @Header('Content-Type', 'application/pdf') @Header('Content-Disposition', 'attachment; filename="kardex.pdf"') kardexPdf() { return this.reports.kardexPdf(); }
  @Get('stock-bajo.pdf') @Header('Content-Type', 'application/pdf') @Header('Content-Disposition', 'attachment; filename="stock-bajo.pdf"') stockLowPdf() { return this.reports.stockLowPdf(); }
  @Get('inventory.pdf') @Header('Content-Type', 'application/pdf') @Header('Content-Disposition', 'attachment; filename="inventario.pdf"') inventoryPdf() { return this.reports.inventoryPdf(); }
  @Get('inventory.xlsx') @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') @Header('Content-Disposition', 'attachment; filename="inventario.xlsx"') inventoryExcel() { return this.reports.inventoryExcel(); }
  @Get('balance-mensual.pdf') @Header('Content-Type', 'application/pdf') @Header('Content-Disposition', 'attachment; filename="balance-mensual.pdf"') monthlyPdf(@Query('year') year = String(new Date().getFullYear()), @Query('month') month = String(new Date().getMonth() + 1)) { return this.reports.monthlyPdf(Number(year), Number(month)); }
  @Get('balance-mensual.xlsx') @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') @Header('Content-Disposition', 'attachment; filename="balance-mensual.xlsx"') monthlyExcel(@Query('year') year = String(new Date().getFullYear()), @Query('month') month = String(new Date().getMonth() + 1)) { return this.reports.monthlyExcel(Number(year), Number(month)); }
  @Get('purchases') purchases() { return this.reports.purchasesRows(); }
}
