import { getDoc, putDoc } from './mpStore.js';

const NOTIFY_KEY = 'mp/notify.json';
const DEBOUNCE_MS = 25_000;

export interface NotifyConfig {
  ntfyTopic?: string;
  webhookUrl?: string;
  lastSentAt?: number;
}

export async function getNotifyConfig(): Promise<NotifyConfig> {
  const stored = (await getDoc<NotifyConfig>(NOTIFY_KEY)) ?? {};
  return {
    ntfyTopic: stored.ntfyTopic || (process.env.NTFY_TOPIC ?? '').trim() || undefined,
    webhookUrl: stored.webhookUrl || (process.env.NOTIFY_WEBHOOK_URL ?? '').trim() || undefined,
    lastSentAt: stored.lastSentAt ?? 0,
  };
}

export async function saveNotifyConfig(input: {
  ntfyTopic?: string;
  webhookUrl?: string;
}): Promise<NotifyConfig> {
  const current = (await getDoc<NotifyConfig>(NOTIFY_KEY)) ?? {};
  const next: NotifyConfig = {
    ntfyTopic:
      input.ntfyTopic !== undefined
        ? input.ntfyTopic.trim().replace(/^https?:\/\/ntfy\.sh\//i, '') || undefined
        : current.ntfyTopic,
    webhookUrl:
      input.webhookUrl !== undefined
        ? input.webhookUrl.trim() || undefined
        : current.webhookUrl,
    lastSentAt: current.lastSentAt ?? 0,
  };
  await putDoc(NOTIFY_KEY, next);
  return next;
}

export function maskNtfyTopic(topic: string | undefined): string | undefined {
  if (!topic) return undefined;
  if (topic.length <= 4) return '****';
  return `${topic.slice(0, 3)}…${topic.slice(-2)}`;
}

export async function sendLiveAlert(params: {
  title: string;
  message: string;
  joinUrl: string;
  force?: boolean;
}): Promise<{ ok: boolean; sentTo: string[]; error?: string }> {
  const cfg = await getNotifyConfig();
  const sentTo: string[] = [];

  if (!cfg.ntfyTopic && !cfg.webhookUrl) {
    return {
      ok: false,
      sentTo,
      error: 'No ntfy.sh topic or webhook URL configured.',
    };
  }

  const now = Date.now();
  if (!params.force && cfg.lastSentAt && now - cfg.lastSentAt < DEBOUNCE_MS) {
    return { ok: true, sentTo: ['debounced'] };
  }

  const errors: string[] = [];

  if (cfg.ntfyTopic) {
    try {
      const url = `https://ntfy.sh/${encodeURIComponent(cfg.ntfyTopic)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Title: params.title,
          Click: params.joinUrl,
          Priority: 'high',
          Tags: 'chess_pawn,spades',
        },
        body: `${params.message}\n${params.joinUrl}`,
      });
      if (res.ok) {
        sentTo.push('ntfy.sh');
      } else {
        errors.push(`ntfy HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? `ntfy: ${err.message}` : 'ntfy failed');
    }
  }

  if (cfg.webhookUrl) {
    try {
      const res = await fetch(cfg.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `**${params.title}** — ${params.message}\n${params.joinUrl}`,
          text: `${params.title} — ${params.message} (${params.joinUrl})`,
          title: params.title,
          message: params.message,
          url: params.joinUrl,
        }),
      });
      if (res.ok) {
        sentTo.push('webhook');
      } else {
        errors.push(`webhook HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? `webhook: ${err.message}` : 'webhook failed');
    }
  }

  if (sentTo.length > 0) {
    await putDoc(NOTIFY_KEY, { ...cfg, lastSentAt: now });
  }

  return {
    ok: sentTo.length > 0,
    sentTo,
    error: errors.length > 0 ? errors.join('; ') : undefined,
  };
}
