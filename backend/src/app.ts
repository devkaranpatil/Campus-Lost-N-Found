/**
 * Configures the Express application, middleware, health check, and API route mounting.
 *
 * File: backend/src/app.ts
 */

import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'path';
import authRoutes from './routes/auth.routes';
import itemRoutes from './routes/item.routes';
import claimRoutes from './routes/claim.routes';
import adminRoutes from './routes/admin.routes';
import notificationRoutes from './routes/notification.routes';
import { notFound, errorHandler } from './middleware/error.middleware';

const app: Application = express();

// Allow multiple comma-separated origins so two laptops on the same
// network can each run the frontend and still hit this one backend.
// Auth is header-based (Authorization: Bearer <token>), not cookies, so
// no `credentials: true` is needed here - that keeps this working over
// plain HTTP across machines instead of hitting SameSite/Secure cookie
// restrictions.
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim());

app.use(
  cors({
    origin: (origin, callback) => {
      // allow tools like curl/Postman with no origin header
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked for origin: ${origin}`));
      }
    },
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

// Health check - used in Phase 1 verification
app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    message: 'Campus Lost & Found API is running',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);
// Route mounting will grow here in later phases:
// app.use('/api/users', userRoutes);
// app.use('/api/notifications', notificationRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
