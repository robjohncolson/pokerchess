import { CHESS_ARCHETYPES, POKER_ARCHETYPES } from '../../../shared/archetypes.js';
import type {
  CardCode,
  ChessArchetypeId,
  ChessCandidateMove,
  DebriefReport,
  LegalPokerActions,
  OpponentHudStats,
  PokerActionRecord,
  PokerActionType,
  PokerArchetypeId,
  PokerStreet,
  ShowdownResult,
} from '../../../shared/types.js';
import { getConfig } from '../config.js';
import type { HeroShoveProfile } from '../engines/poker/bot.js';

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export async function callDeepSeekJson<T>(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 15000
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const cfg = getConfig();
  if (!cfg.deepseekApiKey) {
    return {
      ok: false,
      error: 'DEEPSEEK_API_KEY is not set in .env — using local algorithmic engine.',
    };
  }

  const isReasoner = cfg.deepseekModel.toLowerCase().includes('reasoner');
  const body: Record<string, unknown> = {
    model: cfg.deepseekModel,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    stream: false,
    max_tokens: isReasoner ? 1000 : 420,
  };
  if (!isReasoner) {
    body.temperature = 0.75;
    body.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${cfg.deepseekBaseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.deepseekApiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        ok: false,
        error: `DeepSeek API HTTP ${res.status}${text ? `: ${text.slice(0, 140)}` : ''}`,
      };
    }

    const payload = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      return { ok: false, error: 'DeepSeek returned an empty message.' };
    }

    const parsed = JSON.parse(stripCodeFences(content)) as T;
    return { ok: true, data: parsed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown network error';
    return { ok: false, error: `DeepSeek call failed: ${msg}` };
  } finally {
    clearTimeout(timer);
  }
}

export async function testDeepSeekConnection(): Promise<{
  ok: boolean;
  latencyMs: number;
  model: string;
  message: string;
}> {
  const cfg = getConfig();
  if (!cfg.deepseekApiKey) {
    return {
      ok: false,
      latencyMs: 0,
      model: cfg.deepseekModel,
      message: 'No DEEPSEEK_API_KEY configured. Copy .env.example to .env and add your key.',
    };
  }
  const start = Date.now();
  const res = await callDeepSeekJson<{ status: string }>(
    'Respond with strictly JSON: {"status":"ready"}.',
    'Ping test.',
    10000
  );
  const latencyMs = Date.now() - start;
  if (!res.ok) {
    return {
      ok: false,
      latencyMs,
      model: cfg.deepseekModel,
      message: res.error,
    };
  }
  return {
    ok: true,
    latencyMs,
    model: cfg.deepseekModel,
    message: `Connected to ${cfg.deepseekModel} (${latencyMs}ms).`,
  };
}

export interface DeepSeekPokerContext {
  opponentName: string;
  archetype: PokerArchetypeId;
  tiltLevel: number;
  holeCards: CardCode[];
  board: CardCode[];
  street: PokerStreet;
  pot: number;
  stack: number;
  positionLabel: string;
  legal: LegalPokerActions;
  heroHud: OpponentHudStats;
  recentActions: string[];
  facingAllIn?: boolean;
  heroShoveProfile?: HeroShoveProfile;
  recentHandSummaries?: string[];
  mathAnchor: {
    handName: string;
    equityPct: number;
    draws: string[];
    boardTexture: string;
    baselineAction: PokerActionType;
    baselineRaiseTo?: number;
  };
}

export function enforceAllInGuardrail(
  decision: {
    action: PokerActionType;
    raiseTo?: number;
    tableTalk?: string;
    internalRead: string;
  },
  ctx: Pick<DeepSeekPokerContext, 'facingAllIn' | 'legal' | 'mathAnchor' | 'heroShoveProfile'>
): {
  action: PokerActionType;
  raiseTo?: number;
  tableTalk?: string;
  internalRead: string;
} {
  if (!ctx.facingAllIn) return decision;

  // Anti-cowardice: do not fold profitable calls or shove-spam punishments
  if (
    decision.action === 'fold' &&
    ctx.legal.canCall &&
    (ctx.mathAnchor.baselineAction === 'call' || ctx.mathAnchor.baselineAction === 'all_in')
  ) {
    const clearValueCall = ctx.mathAnchor.equityPct >= ctx.legal.potOddsPct + 3;
    const spamPunishCall =
      Boolean(ctx.heroShoveProfile?.isShoveSpamming) &&
      ctx.mathAnchor.equityPct >= ctx.legal.potOddsPct - 1;
    if (clearValueCall || spamPunishCall) {
      return {
        ...decision,
        action: 'call',
        raiseTo: undefined,
        tableTalk: ctx.heroShoveProfile?.isShoveSpamming
          ? 'All-in again? I’m calling you down.'
          : decision.tableTalk || 'Too much equity to fold — I call.',
        internalRead: `${decision.internalRead} [Math guardrail: called shove at ${ctx.mathAnchor.equityPct}% eq vs ${ctx.legal.potOddsPct}% pot odds]`,
      };
    }
  }

  // Anti-spew: do not donate stacks with hopeless trash (e.g., 32o/72o)
  if (
    (decision.action === 'call' || decision.action === 'all_in') &&
    ctx.legal.canFold &&
    ctx.mathAnchor.baselineAction === 'fold' &&
    ctx.mathAnchor.equityPct <= ctx.legal.potOddsPct - 7
  ) {
    return {
      ...decision,
      action: 'fold',
      raiseTo: undefined,
      tableTalk: 'Too weak to call it off — I’ll wait for a better spot.',
      internalRead: `${decision.internalRead} [Anti-spew guardrail: folded at ${ctx.mathAnchor.equityPct}% eq vs ${ctx.legal.potOddsPct}% pot odds]`,
    };
  }

  return decision;
}

export function validatePokerDecision(
  raw: Partial<{ action: string; raiseTo: number; tableTalk: string; internalRead: string }>,
  legal: LegalPokerActions
): {
  action: PokerActionType;
  raiseTo?: number;
  tableTalk?: string;
  internalRead: string;
} | null {
  const allowed: PokerActionType[] = ['fold', 'check', 'call', 'bet', 'raise', 'all_in'];
  const normalized = (raw.action ?? '').toLowerCase().trim() as PokerActionType;
  if (!allowed.includes(normalized)) return null;

  let action: PokerActionType = normalized;
  let raiseTo = typeof raw.raiseTo === 'number' && Number.isFinite(raw.raiseTo)
    ? Math.round(raw.raiseTo)
    : undefined;

  if (action === 'fold' && !legal.canFold) action = legal.canCheck ? 'check' : 'call';
  if (action === 'check' && !legal.canCheck) action = legal.canCall ? 'call' : 'fold';
  if (action === 'call' && !legal.canCall) action = legal.canCheck ? 'check' : 'fold';
  if (action === 'bet' && !legal.canBet) {
    action = legal.canRaise ? 'raise' : legal.canCall ? 'call' : 'check';
  }
  if (action === 'raise' && !legal.canRaise) {
    action = legal.canBet ? 'bet' : legal.canCall ? 'call' : 'check';
  }

  if (action === 'bet' || action === 'raise') {
    const target = raiseTo ?? legal.minRaiseTo;
    raiseTo = Math.max(legal.minRaiseTo, Math.min(legal.maxBetTo, target));
  } else if (action === 'all_in') {
    raiseTo = legal.maxBetTo;
  } else {
    raiseTo = undefined;
  }

  const talk =
    typeof raw.tableTalk === 'string' && raw.tableTalk.trim().length > 0
      ? raw.tableTalk.trim().slice(0, 140)
      : undefined;

  return {
    action,
    raiseTo,
    tableTalk: talk,
    internalRead:
      typeof raw.internalRead === 'string' && raw.internalRead.trim().length > 0
        ? raw.internalRead.trim().slice(0, 220)
        : 'DeepSeek hybrid decision.',
  };
}

export async function getDeepSeekPokerDecision(
  ctx: DeepSeekPokerContext
): Promise<
  | {
      ok: true;
      action: PokerActionType;
      raiseTo?: number;
      tableTalk?: string;
      internalRead: string;
    }
  | { ok: false; fallbackReason: string }
> {
  const meta = POKER_ARCHETYPES[ctx.archetype];
  const systemPrompt = `You are playing No-Limit Texas Hold'em as "${ctx.opponentName}", archetype "${meta.name}" (${meta.alias}).
Interpersonal trait: ${meta.interpersonalTrait}
You are grounded by a local math anchor (hand equity & baseline action). You may deviate creatively for bluffs, traps, or ego-driven plays that stay true to your archetype and tilt level.
Never blindly fold to an all-in out of fear. Always compare mathAnchor.equityPct against legalActions.potOddsPct and read heroShoveProfile + recentHandSummaries.
Against a shove-spammer, call profitably whenever your true equity is ~50%+ (any pair, any Ace, strong Kings/Queens/Jacks) — and still fold sub-42% trash like 72o or 32o so you punish their shoves instead of donating chips.
Call out repeated shoves naturally in tableTalk when you snap-call!
Keep tableTalk natural, punchy (max 1 short sentence, optional), and never reveal your exact cards.
Respond strictly as JSON:
{"action":"fold|check|call|bet|raise|all_in","raiseTo":number_or_null,"tableTalk":"string","internalRead":"short hidden thought"}`;

  const userPrompt = JSON.stringify({
    street: ctx.street,
    position: ctx.positionLabel,
    holeCards: ctx.holeCards,
    board: ctx.board,
    pot: ctx.pot,
    yourStack: ctx.stack,
    tiltLevel: ctx.tiltLevel,
    facingAllIn: Boolean(ctx.facingAllIn),
    heroShoveProfile: ctx.heroShoveProfile ?? null,
    recentHandSummaries: ctx.recentHandSummaries ?? [],
    legalActions: ctx.legal,
    mathAnchor: ctx.mathAnchor,
    heroHud: ctx.heroHud,
    recentActions: ctx.recentActions,
  });

  const res = await callDeepSeekJson<{
    action: string;
    raiseTo?: number;
    tableTalk?: string;
    internalRead?: string;
  }>(systemPrompt, userPrompt);

  if (!res.ok) {
    return { ok: false, fallbackReason: res.error };
  }

  const validated = validatePokerDecision(res.data, ctx.legal);
  if (!validated) {
    return {
      ok: false,
      fallbackReason: 'DeepSeek returned an invalid poker action — used algorithmic baseline.',
    };
  }

  const guarded = enforceAllInGuardrail(validated, ctx);
  return { ok: true, ...guarded };
}

export interface DeepSeekChessContext {
  opponentName: string;
  archetype: ChessArchetypeId;
  tiltLevel: number;
  fen: string;
  heroColor: 'w' | 'b';
  recentSan: string[];
  candidates: ChessCandidateMove[];
  materialDeltaForOpponent: number;
}

export function validateChessDecision(
  raw: Partial<{ san: string; tableTalk: string; hiddenIntent: string; psychologicalRead: string }>,
  candidates: ChessCandidateMove[]
): {
  candidate: ChessCandidateMove;
  tableTalk?: string;
  hiddenIntent: string;
  psychologicalRead?: string;
} | null {
  const pickedSan = (raw.san ?? '').trim();
  const match = candidates.find(
    (c) => c.san === pickedSan || c.san.replace(/[+#]$/, '') === pickedSan.replace(/[+#]$/, '')
  );
  if (!match) return null;

  return {
    candidate: match,
    tableTalk:
      typeof raw.tableTalk === 'string' && raw.tableTalk.trim().length > 0
        ? raw.tableTalk.trim().slice(0, 140)
        : undefined,
    hiddenIntent:
      typeof raw.hiddenIntent === 'string' && raw.hiddenIntent.trim().length > 0
        ? raw.hiddenIntent.trim().slice(0, 200)
        : match.summary,
    psychologicalRead:
      typeof raw.psychologicalRead === 'string' && raw.psychologicalRead.trim().length > 0
        ? raw.psychologicalRead.trim().slice(0, 180)
        : undefined,
  };
}

export async function getDeepSeekChessDecision(
  ctx: DeepSeekChessContext
): Promise<
  | {
      ok: true;
      candidate: ChessCandidateMove;
      tableTalk?: string;
      hiddenIntent: string;
      psychologicalRead?: string;
    }
  | { ok: false; fallbackReason: string }
> {
  const meta = CHESS_ARCHETYPES[ctx.archetype];
  const systemPrompt = `You are playing chess as "${ctx.opponentName}", archetype "${meta.name}" (${meta.alias}).
Interpersonal style: ${meta.interpersonalTrait}
You MUST choose one exact SAN move from the provided legal "candidates" array — do NOT invent any move outside that list.
Choose the candidate that best embodies your psychological style and current tilt level (${ctx.tiltLevel}/100).
Keep tableTalk brief, witty, and in-character (max 1 sentence).
Respond strictly as JSON:
{"san":"exact SAN from candidates","tableTalk":"string","hiddenIntent":"what trap/plan you're setting","psychologicalRead":"brief read on opponent's last move"}`;

  const userPrompt = JSON.stringify({
    fen: ctx.fen,
    yourColor: ctx.heroColor === 'w' ? 'black' : 'white',
    materialDeltaForYou: ctx.materialDeltaForOpponent,
    tiltLevel: ctx.tiltLevel,
    recentMoves: ctx.recentSan.slice(-10),
    candidates: ctx.candidates.map((c) => ({
      san: c.san,
      evalCp: c.evalCp,
      tags: c.tags,
      summary: c.summary,
    })),
  });

  const res = await callDeepSeekJson<{
    san: string;
    tableTalk?: string;
    hiddenIntent?: string;
    psychologicalRead?: string;
  }>(systemPrompt, userPrompt);

  if (!res.ok) {
    return { ok: false, fallbackReason: res.error };
  }

  const validated = validateChessDecision(res.data, ctx.candidates);
  if (!validated) {
    return {
      ok: false,
      fallbackReason: 'DeepSeek picked a move outside candidate list — used algorithmic engine.',
    };
  }
  return { ok: true, ...validated };
}

export async function generatePokerDebrief(ctx: {
  dealMode: string;
  heroHoleCards: CardCode[];
  communityCards: CardCode[];
  actionLog: PokerActionRecord[];
  showdown: ShowdownResult | null;
  opponents: {
    name: string;
    archetype: PokerArchetypeId;
    tiltLevel: number;
    holeCards: CardCode[];
    hud: OpponentHudStats;
  }[];
  heroHud: OpponentHudStats;
  internalNotes: string[];
  preferDeepSeek: boolean;
}): Promise<DebriefReport> {
  const primaryOpp = ctx.opponents[0];
  const meta = primaryOpp ? POKER_ARCHETYPES[primaryOpp.archetype] : POKER_ARCHETYPES.bully;

  const fallback: DebriefReport = {
    source: 'algorithm',
    summary: ctx.showdown
      ? `Net hand result: ${ctx.showdown.netHeroChange >= 0 ? '+' : ''}$${ctx.showdown.netHeroChange}. Primary opponent was ${primaryOpp?.name ?? 'Opponent'} (${meta.name}).`
      : 'Hand debrief generated from local interpersonal analysis.',
    whatYourLineSignaled:
      ctx.actionLog.filter((a) => a.seatIndex === 0 && (a.action === 'bet' || a.action === 'raise')).length > 0
        ? 'Your betting/raising actions claimed initiative and polarized how opponents viewed your hand strength.'
        : 'Your checks and calls looked capped and invited pressure from aggressive archetypes.',
    opponentRead: primaryOpp
      ? `${primaryOpp.name} plays as ${meta.name} (${meta.alias}). ${meta.interpersonalTrait}`
      : 'Watch sizing spikes and street-by-street frequency shifts.',
    exploitativeAdjustment: meta.howToExploit[0],
    keyTakeaway:
      primaryOpp?.tiltLevel && primaryOpp.tiltLevel >= 45
        ? `Notice the emotional escalation (${primaryOpp.tiltLevel}% tilt). Shift from bluffing to calm value extraction.`
        : meta.howToExploit[1] ?? meta.howToExploit[0],
  };

  if (!ctx.preferDeepSeek) return fallback;

  const systemPrompt = `You are a sharp interpersonal Poker coach analyzing how two humans read each other's intent, pressure, and emotional leaks.
Respond strictly as JSON with 5 concise fields:
{"summary":"","whatYourLineSignaled":"","opponentRead":"","exploitativeAdjustment":"","keyTakeaway":""}`;

  const userPrompt = JSON.stringify({
    dealMode: ctx.dealMode,
    heroHoleCards: ctx.heroHoleCards,
    communityCards: ctx.communityCards,
    heroHud: ctx.heroHud,
    opponents: ctx.opponents.map((o) => ({
      name: o.name,
      archetype: POKER_ARCHETYPES[o.archetype].name,
      tiltLevel: o.tiltLevel,
      holeCards: o.holeCards,
      hud: o.hud,
    })),
    actionLog: ctx.actionLog.slice(-18),
    internalNotes: ctx.internalNotes.slice(-8),
    netHeroChange: ctx.showdown?.netHeroChange ?? 0,
  });

  const res = await callDeepSeekJson<Omit<DebriefReport, 'source'>>(systemPrompt, userPrompt);
  if (!res.ok) return fallback;

  return {
    source: 'deepseek',
    summary: res.data.summary || fallback.summary,
    whatYourLineSignaled: res.data.whatYourLineSignaled || fallback.whatYourLineSignaled,
    opponentRead: res.data.opponentRead || fallback.opponentRead,
    exploitativeAdjustment: res.data.exploitativeAdjustment || fallback.exploitativeAdjustment,
    keyTakeaway: res.data.keyTakeaway || fallback.keyTakeaway,
  };
}

export async function generateChessDebrief(ctx: {
  opponentName: string;
  archetype: ChessArchetypeId;
  tiltLevel: number;
  heroColor: 'w' | 'b';
  status: string;
  winner: string | null;
  recentMoves: { color: string; san: string; hiddenIntent?: string; tags?: string[] }[];
  materialDelta: number;
  preferDeepSeek: boolean;
}): Promise<DebriefReport> {
  const meta = CHESS_ARCHETYPES[ctx.archetype];
  const fallback: DebriefReport = {
    source: 'algorithm',
    summary: `Facing ${ctx.opponentName} (${meta.name}). Material balance for you: ${ctx.materialDelta >= 0 ? '+' : ''}${ctx.materialDelta}. Status: ${ctx.status}.`,
    whatYourLineSignaled:
      ctx.materialDelta > 1
        ? 'You converted tactical or positional pressure into material — expect desperate counterplay if they tilt.'
        : ctx.materialDelta < -1
        ? 'Falling behind in material gave your opponent psychological permission to simplify or pile on pressure.'
        : 'The position remains contested — both sides are fighting over initiative and nerves.',
    opponentRead: `${meta.name}: ${meta.interpersonalTrait}`,
    exploitativeAdjustment: meta.howToExploit[0],
    keyTakeaway: meta.howToExploit[1] ?? meta.howToExploit[0],
  };

  if (!ctx.preferDeepSeek) return fallback;

  const systemPrompt = `You are a Chess & interpersonal psychology coach reviewing a game focused on reading opponent intent, traps, pressure, and emotional discipline.
Respond strictly as JSON:
{"summary":"","whatYourLineSignaled":"","opponentRead":"","exploitativeAdjustment":"","keyTakeaway":""}`;

  const res = await callDeepSeekJson<Omit<DebriefReport, 'source'>>(
    systemPrompt,
    JSON.stringify({
      opponentName: ctx.opponentName,
      archetype: meta.name,
      tiltLevel: ctx.tiltLevel,
      heroColor: ctx.heroColor,
      status: ctx.status,
      winner: ctx.winner,
      materialDelta: ctx.materialDelta,
      recentMoves: ctx.recentMoves.slice(-14),
    })
  );

  if (!res.ok) return fallback;

  return {
    source: 'deepseek',
    summary: res.data.summary || fallback.summary,
    whatYourLineSignaled: res.data.whatYourLineSignaled || fallback.whatYourLineSignaled,
    opponentRead: res.data.opponentRead || fallback.opponentRead,
    exploitativeAdjustment: res.data.exploitativeAdjustment || fallback.exploitativeAdjustment,
    keyTakeaway: res.data.keyTakeaway || fallback.keyTakeaway,
  };
}
