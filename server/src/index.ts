import { app } from './app.js';
import { getConfig } from './config.js';

const cfg = getConfig();

app.listen(cfg.port, () => {
  console.log(
    `[PokerChess server] listening on http://localhost:${cfg.port} | DeepSeek configured: ${cfg.deepseekApiKey.length > 0}`
  );
});
