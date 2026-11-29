import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { verifyFirebaseIdToken, type TokenVerifier } from './firebaseAdmin.ts';
import {
  FirestoreAdminRepository,
  InMemoryDataRepository,
  type IDataRepository,
} from './repositories/dataRepository.ts';
import { createApiRouter } from './routes/apiRouter.ts';

export interface CreateServerAppOptions {
  repo?: IDataRepository;
  tokenVerifier?: TokenVerifier;
  bootstrapAdminEmail?: string;
  webhookSecret?: string;
}

export function createServerApp(options: CreateServerAppOptions = {}): Express {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (
          allowedOrigins.includes(origin) ||
          origin.endsWith('.run.app') ||
          origin.startsWith('http://localhost:')
        ) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.post('/api/v1/businesses/:businessId/media', express.json({ limit: '8mb' }));
  app.post('/api/v1/admin/backup/restore', express.json({ limit: '2mb' }));
  app.use(express.json({ limit: '64kb' }));

  const repo =
    options.repo ??
    (process.env.ADMIN_FIRESTORE_ENABLED === 'true'
      ? new FirestoreAdminRepository()
      : new InMemoryDataRepository());

  const tokenVerifier = options.tokenVerifier ?? verifyFirebaseIdToken;

  app.use(
    '/api/v1',
    createApiRouter({
      repo,
      tokenVerifier,
      bootstrapAdminEmail: options.bootstrapAdminEmail,
      webhookSecret: options.webhookSecret,
    })
  );

  app.use('/api/*', (_req, res) => {
    res.status(404).json({
      error: 'ENDPOINT_NOT_FOUND',
      messageAr: 'نقطة النهاية المطلوبة غير موجودة.',
    });
  });

  return app;
}
