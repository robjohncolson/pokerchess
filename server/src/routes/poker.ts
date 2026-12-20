import { Router, type Request, type Response } from 'express';
import type { CardCode, DealMode, OpponentEngine, PokerActionType, PokerArchetypeId } from '../../../shared/types.js';
import { parseCardInput } from '../engines/poker/deck.js';
import { PokerTableSession, type PokerSessionSnapshot } from '../engines/poker/table.js';
import { generatePokerDebrief } from '../services/deepseek.js';
import { decryptState, encryptState } from '../services/stateCrypto.js';

export const pokerRouter = Router();

const STATE_HEADER = 'x-pokerchess-state';
const sessions = new Map<string, PokerTableSession>();

function resolveSession(req: Request): PokerTableSession | null {
  const id = req.params.id;
  const cached = sessions.get(id);
  if (cached) return cached;

  const bodyToken = (req.body as { _stateToken?: string } | undefined)?._stateToken;
  const token = bodyToken ?? req.header(STATE_HEADER);
  const snapshot = decryptState<PokerSessionSnapshot>(token);
  if (snapshot && snapshot.sessionId === id) {
    const hydrated = PokerTableSession.deserialize(snapshot);
    sessions.set(id, hydrated);
    return hydrated;
  }
  return null;
}

function sendSessionState(
  res: Response,
  session: PokerTableSession,
  status: number,
  body: unknown
) {
  const _stateToken = encryptState(session.serialize());
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    res.status(status).json({ ...(body as Record<string, unknown>), _stateToken });
  } else {
    res.status(status).json(body);
  }
}

pokerRouter.post('/sessions', async (req, res) => {
  try {
    const body = req.body ?? {};
    const session = new PokerTableSession({
      dealMode: (body.dealMode as DealMode) ?? 'physical',
      numPlayers: Number(body.numPlayers ?? 2),
      engine: (body.engine as OpponentEngine) ?? 'algorithm',
      mysteryMode: Boolean(body.mysteryMode),
      archetypes: Array.isArray(body.archetypes) ? (body.archetypes as PokerArchetypeId[]) : undefined,
      smallBlind: Number(body.smallBlind ?? 10),
      bigBlind: Number(body.bigBlind ?? 20),
      startingStack: Number(body.startingStack ?? 1000),
    });

    sessions.set(session.sessionId, session);
    const state = await session.kickoffInitialHand();
    sendSessionState(res, session, 201, state);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create poker session.' });
  }
});

pokerRouter.get('/sessions/:id', (req, res) => {
  const session = resolveSession(req);
  if (!session) return res.status(404).json({ error: 'Poker session not found.' });
  sendSessionState(res, session, 200, session.getPublicState());
});

pokerRouter.post('/sessions/:id/new-hand', async (req, res) => {
  const session = resolveSession(req);
  if (!session) return res.status(404).json({ error: 'Poker session not found.' });
  try {
    const state = await session.startNewHand();
    sendSessionState(res, session, 200, state);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to start new hand.' });
  }
});

pokerRouter.post('/sessions/:id/physical-cards', async (req, res) => {
  const session = resolveSession(req);
  if (!session) return res.status(404).json({ error: 'Poker session not found.' });
  try {
    let cards: CardCode[] = [];
    if (Array.isArray(req.body?.cards)) {
      cards = req.body.cards as CardCode[];
    } else if (typeof req.body?.text === 'string') {
      const parsed = parseCardInput(req.body.text);
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      cards = parsed.cards;
    } else {
      return res.status(400).json({ error: 'Provide either "cards" array or "text" string.' });
    }

    const state = await session.submitPhysicalCards(cards);
    sendSessionState(res, session, 200, state);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to apply physical cards.' });
  }
});

pokerRouter.post('/sessions/:id/action', async (req, res) => {
  const session = resolveSession(req);
  if (!session) return res.status(404).json({ error: 'Poker session not found.' });
  try {
    const action = String(req.body?.action ?? '') as PokerActionType;
    const amount = req.body?.amount !== undefined ? Number(req.body.amount) : undefined;
    const state = await session.submitHeroAction(action, amount);
    sendSessionState(res, session, 200, state);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid poker action.' });
  }
});

pokerRouter.post('/sessions/:id/guess-archetype', (req, res) => {
  const session = resolveSession(req);
  if (!session) return res.status(404).json({ error: 'Poker session not found.' });
  try {
    const seatIndex = Number(req.body?.seatIndex);
    const guess = String(req.body?.archetype ?? '') as PokerArchetypeId;
    const result = session.guessArchetype(seatIndex, guess);
    sendSessionState(res, session, 200, { result, state: session.getPublicState() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to submit guess.' });
  }
});

pokerRouter.post('/sessions/:id/debrief', async (req, res) => {
  const session = resolveSession(req);
  if (!session) return res.status(404).json({ error: 'Poker session not found.' });
  try {
    const preferDeepSeek = Boolean(req.body?.useDeepSeek ?? session.engine === 'deepseek');
    const ctx = session.getDebriefContext();
    const report = await generatePokerDebrief({ ...ctx, preferDeepSeek });
    res.json(report);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to generate debrief.' });
  }
});
