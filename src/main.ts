import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

export async function bootstrapServer() {
  const app = await NestFactory.create(AppModule, { logger: false });

  await app.init();

  // Return raw Express instance
  return app.getHttpAdapter().getInstance();
}
