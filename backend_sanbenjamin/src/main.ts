import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";

async function bootstrap() {
    const app = await NestFactory.create(AppModule);
    app.setGlobalPrefix("api");
    const corsOrigins = (
        process.env.CORS_ORIGIN ?? "http://localhost:5173,http://127.0.0.1:5173"
    )
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
    app.enableCors({
        origin: corsOrigins,
    });
    app.useGlobalPipes(
        new ValidationPipe({ whitelist: true, transform: true }),
    );

    const config = new DocumentBuilder()
        .setTitle("San Benjamin-SupraMedic API")
        .setDescription("Backend para inventarios, compras y ventas")
        .setVersion("1.0")
        .addBearerAuth()
        .build();
    SwaggerModule.setup(
        "api/docs",
        app,
        SwaggerModule.createDocument(app, config),
    );

    await app.listen(process.env.PORT ?? 3000);
}

bootstrap();
