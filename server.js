import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { initDatabase } from './src/db.js';
import { createLibraryRouter } from './src/routes/library.js';
import { createBackupRouter } from './src/routes/backup.js';
import { createLookupRouter } from './src/routes/lookup.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || './data/dust_collector.sqlite';

const db = initDatabase(DB_PATH);
const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '25mb' }));

// API routes
app.use('/api/lookup', createLookupRouter(db));
app.use('/api', createBackupRouter(db));
app.use('/api', createLibraryRouter(db));

// Static frontend
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// Fallback to index.html for root/SPA navigation
app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Dust Collector server listening on http://localhost:${PORT} (SQLite: ${path.resolve(DB_PATH)})`);
});
