import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { env } from './config/env';

export async function configureApp(app: Awaited<ReturnType<typeof NestFactory.create>>) {
  const expressApp = app.getHttpAdapter().getInstance() as {
    set: (key: string, value: number) => void;
    disable: (name: string) => void;
  };
  expressApp.set('trust proxy', 1);
  expressApp.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(cookieParser());
  app.enableCors({ origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()), credentials: true });
  if (env.NODE_ENV === 'production') {
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.headers['x-forwarded-proto'] === 'https') {
        next();
        return;
      }
      res.status(403).json({ statusCode: 403, message: 'HTTPS is required', code: 'HTTPS_REQUIRED' });
    });
  }
  if (env.NODE_ENV === 'development') {
    const config = new DocumentBuilder()
      .setTitle('TIRH eClinic API')
      .setDescription('Clinic management and teleconsultation API')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  }
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await configureApp(app);
  await app.listen(env.PORT);
}

if (require.main === module) {
  void bootstrap();
}
