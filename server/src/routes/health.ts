import { Router } from 'express';
import { getConfig } from '../config.js';
import { testDeepSeekConnection } from '../services/deepseek.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const cfg = getConfig();
  res.json({
    ok: true,
    deepseekConfigured: cfg.deepseekApiKey.length > 0,
    deepseekModel: cfg.deepseekModel,
    deepseekBaseUrl: cfg.deepseekBaseUrl,
  });
});

healthRouter.post('/test-deepseek', async (_req, res) => {
  const result = await testDeepSeekConnection();
  res.status(result.ok ? 200 : 400).json(result);
});
