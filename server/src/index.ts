import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGeminiRouter, GEMINI_CONFIG } from './gemini.js';

const app = express();
// Cloud Run sits behind a proxy; use X-Forwarded-For so rate limits are per player.
app.set('trust proxy', true);
app.use(express.json({ limit: '8mb' }));

app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err) {
    const bodyErr = err as { type?: string; status?: number };
    if (bodyErr.type === 'entity.too.large' || bodyErr.status === 413) {
      res.status(413).json({ error: 'Request payload too large.' });
      return;
    }
    if (bodyErr.type === 'entity.parse.failed' || bodyErr.status === 400) {
      res.status(400).json({ error: 'Invalid JSON body.' });
      return;
    }
  }
  next(err);
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, gemini: { provider: 'vertex-ai', ...GEMINI_CONFIG } });
});

app.use('/api/gemini', createGeminiRouter());

const here = path.dirname(fileURLToPath(import.meta.url));
const staticDir = process.env.STATIC_DIR ?? path.resolve(here, '../../web/dist');
app.use(express.static(staticDir));
app.get(/^(?!\/api\/).*/, (_req, res) => {
  res.sendFile(path.join(staticDir, 'index.html'));
});

const port = Number(process.env.PORT ?? 8081);
app.listen(port, () => {
  console.log(`server listening on :${port}`);
});
