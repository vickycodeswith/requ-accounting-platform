
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
      exposedHeaders: ['X-Request-Id'],
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(pinoHttp({ logger }));

  // Login protection: maximum 10 attempts per 15 minutes.
  app.use(
    '/api/v1/auth/login',
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // Registration protection: maximum 5 attempts per hour.
  app.use(
    '/api/v1/auth/register',
    rateLimit({
      windowMs: 60 * 60_000,
      limit: 5,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // General API protection.
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: true,
    }),
  );

  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
