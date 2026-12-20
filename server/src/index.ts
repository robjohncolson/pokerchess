import { app } from './app';
import { getConfig } from './config';

const cfg = getConfig();

app.listen(cfg.port, () => {
  console.log(
    `[PokerChess server] listening on http://localhost:${cfg.port} | DeepSeek configured: ${cfg.deepseekApiKey.length > 0}`
  );
});
