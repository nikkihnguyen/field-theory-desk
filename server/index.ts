import express from 'express';
import { spawn } from 'node:child_process';
import { buildFacets, buildStats, queryBookmarks, readBookmarks, type BookmarkQuery } from './bookmarks.js';

const app = express();
const port = Number(process.env.API_PORT ?? 4173);

app.use(express.json());

async function loadCorpus() {
  const records = await readBookmarks();
  return {
    records,
    stats: buildStats(records),
    facets: buildFacets(records)
  };
}

app.get('/api/status', async (_req, res, next) => {
  try {
    const corpus = await loadCorpus();
    res.json({ stats: corpus.stats, facets: corpus.facets });
  } catch (error) {
    next(error);
  }
});

app.get('/api/bookmarks', async (req, res, next) => {
  try {
    const corpus = await loadCorpus();
    const filters = req.query as BookmarkQuery;
    const result = queryBookmarks(corpus.records, filters);
    res.json({ ...result, stats: corpus.stats, facets: corpus.facets });
  } catch (error) {
    next(error);
  }
});

app.post('/api/sync', (_req, res) => {
  const child = spawn('ft', ['sync'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env
  });

  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.on('error', (error) => {
    res.status(500).json({
      ok: false,
      message: `Could not run ft sync: ${error.message}`,
      output
    });
  });
  child.on('close', (code) => {
    res.status(code === 0 ? 200 : 500).json({
      ok: code === 0,
      message: code === 0 ? 'Sync completed.' : `Sync exited with code ${code}.`,
      output
    });
  });
});

app.post('/api/reload', async (_req, res, next) => {
  try {
    const corpus = await loadCorpus();
    res.json({ ok: true, stats: corpus.stats, facets: corpus.facets });
  } catch (error) {
    next(error);
  }
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = error instanceof Error ? error.message : 'Unknown server error';
  res.status(500).json({ error: message });
});

const server = app.listen(port, () => {
  console.log(`Field Theory Desk API listening on http://localhost:${port}`);
});

// In some runners (including certain TS transpile executors), the process can
// exit even though the server is listening if nothing else is keeping the event
// loop referenced. Resuming stdin keeps the dev server alive without impacting
// normal usage.
process.stdin.resume();
server.on('error', (err) => {
  console.error('API server error:', err);
});
