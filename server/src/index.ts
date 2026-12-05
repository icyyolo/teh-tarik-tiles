import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
app.use(express.json({ limit: '1mb' }));

// Gemini runs on Vertex AI. Auth is the Cloud Run service account (Application
// Default Credentials); no API key is used or sent to the client.
const GEMINI = {
  model: process.env.GEMINI_MODEL ?? 'gemini-4-hydrogen',
  project: process.env.GOOGLE_CLOUD_PROJECT ?? 'justbuildlah26sin-6760',
  location: process.env.GOOGLE_CLOUD_LOCATION ?? 'global',
};

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, gemini: { provider: 'vertex-ai', ...GEMINI } });
});

// Stub Gemini routes (bot voices, voice coach). Implemented later.
app.post('/api/gemini/:action', (req, res) => {
  res.status(501).json({ ok: false, action: req.params.action, model: GEMINI.model, message: 'Gemini route not implemented yet' });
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
