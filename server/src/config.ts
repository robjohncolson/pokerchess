import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load .env from project root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export function getConfig() {
  return {
    port: Number(process.env.PORT || 3001),
    deepseekApiKey: (process.env.DEEPSEEK_API_KEY || '').trim(),
    deepseekBaseUrl: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com')
      .trim()
      .replace(/\/+$/, ''),
    deepseekModel: (process.env.DEEPSEEK_MODEL || 'deepseek-chat').trim(),
  };
}
