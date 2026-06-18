"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@nestjs/core");
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const app_module_1 = require("./app.module");
async function bootstrap() {
    const app = await core_1.NestFactory.create(app_module_1.AppModule);
    const configService = app.get(config_1.ConfigService);
    const corsOrigin = configService.get('CORS_ORIGIN', 'http://localhost:3000');
    app.enableCors({
        origin: corsOrigin,
        credentials: true,
        exposedHeaders: ['Content-Disposition', 'X-Total-Count'],
    });
    app.useGlobalPipes(new common_1.ValidationPipe({
        transform: true,
        whitelist: true,
    }));
    const port = configService.get('PORT', 3001);
    await app.listen(port);
    console.log(`DICOM Viewer Backend is running on http://localhost:${port}`);
}
bootstrap();
//# sourceMappingURL=main.js.map