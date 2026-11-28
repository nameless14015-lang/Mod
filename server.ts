import 'dotenv/config';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createApiRouter } from './server/routes/api.ts';
import { cleanupExpiredArtifacts } from './server/worker/jobQueue.ts';

async function startServer(): Promise<void> {
  const app = express();
  const port = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createApiRouter());

  // Global API error handler — never expose internal paths or stack traces
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
    const message =
      status < 500 && err instanceof Error
        ? err.message
        : 'An unexpected server error occurred while processing the request.';
    res.status(status).json({ error: message });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  // Periodic temporary file retention cleanup every 5 minutes
  const cleanupTimer = setInterval(() => {
    void cleanupExpiredArtifacts();
  }, 5 * 60_000);
  cleanupTimer.unref();

  app.listen(port, '0.0.0.0', () => {
    console.log(`ONICK MOD CONVERTER listening on http://localhost:${port}`);
  });
}

void startServer();
