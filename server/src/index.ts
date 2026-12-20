import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { app } from './app.js';
import { getConfig } from './config.js';
import { attachRealtimeServer } from './services/realtime.js';
import { cleanupDisconnectedPlayer } from './routes/live.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');

// Serve built React SPA when running as a unified server (e.g. Railway)
if (fs.existsSync(path.join(clientDist, 'index.html'))) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
      return next();
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const cfg = getConfig();
const server = http.createServer(app);

attachRealtimeServer(server, (playerId) => {
  cleanupDisconnectedPlayer(playerId).catch(() => {});
});

server.listen(cfg.port, '0.0.0.0', () => {
  console.log(
    `[PokerChess server] listening on http://0.0.0.0:${cfg.port} | WS /ws active | DeepSeek configured: ${cfg.deepseekApiKey.length > 0}`
  );
});
