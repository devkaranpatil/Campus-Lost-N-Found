import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import morgan from 'morgan';
import authRoutes from './routes/auth.routes';
import itemRoutes from './routes/item.routes';
import claimRoutes from './routes/claim.routes';
import adminRoutes from './routes/admin.routes';
import notificationRoutes from './routes/notification.routes';
import assistantRoutes from './routes/assistant.routes';
import { notFound, errorHandler } from './middleware/error.middleware';
import { enforceOrigin } from './middleware/requestSecurity.middleware';
import { getAllowedOrigins, getUploadsRoot } from './config/env';
import { AppError } from './utils/AppError';

const app: Application = express();

// Behind a reverse proxy (TRUST_PROXY=1), req.ip must come from
// X-Forwarded-For or every client shares the proxy's rate-limit bucket.
if (process.env.TRUST_PROXY) {
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
}

// Auth is header-based (Authorization: Bearer <token>), not cookies, so
// no `credentials: true` is needed here - that keeps this working over
// plain HTTP across machines instead of hitting SameSite/Secure cookie
// restrictions.
const allowedOrigins = getAllowedOrigins();

app.use(
  cors({
    origin: (origin, callback) => {
      // allow tools like curl/Postman with no origin header
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new AppError(403, `CORS blocked for origin: ${origin}`));
      }
    },
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Uploaded files are only ever images, but never let a browser sniff or
// execute them as anything else.
app.use(
  '/uploads',
  express.static(getUploadsRoot(), {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    },
  })
);

if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    message: 'Campus Lost & Found API is running',
    timestamp: new Date().toISOString(),
  });
});

// Reject cross-site state-changing requests from browsers on unknown origins.
app.use('/api', enforceOrigin);

app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/assistant', assistantRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
