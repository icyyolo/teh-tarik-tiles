import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
app.use(express.json({ limit: '1mb' }));

// Read server-side only. Never sent to the client.
const GEMINI_API_KEY = process.env.GEMINI_API_KEY ?? '';

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, gemini: GEMINI_API_KEY.length > 0 });
});

// Stub Gemini routes (bot voices, voice coach). Implemented later.
app.post('/api/gemini/:action', (req, res) => {
  res.status(501).json({ ok: false, action: req.params.action, message: 'Gemini route not implemented yet' });
});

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
