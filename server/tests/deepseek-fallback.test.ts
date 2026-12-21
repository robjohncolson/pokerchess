import { describe, expect, it } from 'vitest';
import {
  enforceAllInGuardrail,
  getDeepSeekPokerDecision,
  validateChessDecision,
  validatePokerDecision,
} from '../src/services/deepseek';

describe('deepseek hybrid service validation & offline fallback', () => {
  it('falls back gracefully when DEEPSEEK_API_KEY is absent', async () => {
    const origKey = process.env.DEEPSEEK_API_KEY;
    process.env.DEEPSEEK_API_KEY = '';
    try {
      const res = await getDeepSeekPokerDecision({
        opponentName: 'Viktor',
        archetype: 'bully',
        tiltLevel: 20,
        holeCards: ['As', 'Kd'],
        board: [],
        street: 'preflop',
        pot: 30,
        stack: 990,
        positionLabel: 'BTN/SB',
        legal: {
          canFold: true,
          canCheck: false,
          canCall: true,
          callAmount: 10,
          canBet: false,
          canRaise: true,
          minRaiseTo: 40,
          maxBetTo: 1000,
          potOddsPct: 25,
          spr: 33,
        },
        heroHud: {
          handsPlayed: 0,
          vpipPct: 0,
          pfrPct: 0,
          aggressionFactor: 0,
          foldToBetPct: 0,
          showdownWins: 0,
        },
        recentActions: [],
        mathAnchor: {
          handName: 'High Card',
          equityPct: 65,
          draws: [],
          boardTexture: 'preflop',
          baselineAction: 'raise',
          baselineRaiseTo: 60,
        },
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.fallbackReason).toContain('DEEPSEEK_API_KEY');
      }
    } finally {
      process.env.DEEPSEEK_API_KEY = origKey;
    }
  });

  it('clamps out-of-range DeepSeek poker raise sizes to strictly legal bounds', () => {
    const legal = {
      canFold: true,
      canCheck: false,
      canCall: true,
      callAmount: 20,
      canBet: false,
      canRaise: true,
      minRaiseTo: 60,
      maxBetTo: 300,
      potOddsPct: 20,
      spr: 3,
    };
    const lowClamped = validatePokerDecision(
      { action: 'raise', raiseTo: 10, tableTalk: 'Tiny raise' },
      legal
    );
    expect(lowClamped?.action).toBe('raise');
    expect(lowClamped?.raiseTo).toBe(60);

    const highClamped = validatePokerDecision(
      { action: 'raise', raiseTo: 9999 },
      legal
    );
    expect(highClamped?.raiseTo).toBe(300);

    const illegalCheck = validatePokerDecision({ action: 'check' }, legal);
    expect(illegalCheck?.action).toBe('call');
  });

  it('rejects chess moves outside the top candidate list', () => {
    const candidates = [
      { san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4', evalCp: 30, tags: ['bully_space'], summary: 'Takes center' },
      { san: 'd4', uci: 'd2d4', from: 'd2', to: 'd4', evalCp: 28, tags: ['solid'], summary: 'Takes center' },
    ];
    expect(validateChessDecision({ san: 'Qh5' }, candidates)).toBeNull();
    const ok = validateChessDecision({ san: 'e4', tableTalk: 'Center is mine.' }, candidates);
    expect(ok?.candidate.san).toBe('e4');
  });

  it('enforceAllInGuardrail overrides timid folds on value calls and shove-spam while allowing air folds', () => {
    const legal = {
      canFold: true,
      canCheck: false,
      canCall: true,
      callAmount: 980,
      canBet: false,
      canRaise: false,
      minRaiseTo: 1000,
      maxBetTo: 1000,
      potOddsPct: 49,
      spr: 0,
    };

    const valueOverride = enforceAllInGuardrail(
      { action: 'fold', internalRead: 'Scared of big bet.' },
      {
        facingAllIn: true,
        legal,
        mathAnchor: {
          handName: 'Pocket Pair',
          equityPct: 68,
          draws: [],
          boardTexture: 'preflop',
          baselineAction: 'call',
        },
      }
    );
    expect(valueOverride.action).toBe('call');
    expect(valueOverride.internalRead).toContain('Math guardrail');

    const spamOverride = enforceAllInGuardrail(
      { action: 'fold', internalRead: 'Too much pressure.' },
      {
        facingAllIn: true,
        legal,
        heroShoveProfile: {
          handsObserved: 3,
          allInHands: 3,
          allInPct: 100,
          consecutiveAllIns: 3,
          isShoveSpamming: true,
          suspicionLevel: 'maniac',
        },
        mathAnchor: {
          handName: 'Pair',
          equityPct: 48,
          draws: [],
          boardTexture: 'dry',
          baselineAction: 'call',
        },
      }
    );
    expect(spamOverride.action).toBe('call');
    expect(spamOverride.tableTalk).toContain('All-in again?');

    const airFold = enforceAllInGuardrail(
      { action: 'fold', internalRead: 'Garbage hand.' },
      {
        facingAllIn: true,
        legal,
        mathAnchor: {
          handName: 'High Card',
          equityPct: 22,
          draws: [],
          boardTexture: 'dry',
          baselineAction: 'fold',
        },
      }
    );
    expect(airFold.action).toBe('fold');

    // Anti-spew: override reckless call with hopeless trash (32o ~32% vs 49% pot odds)
    const spewOverride = enforceAllInGuardrail(
      { action: 'call', internalRead: 'I feel like gambling with 32o.' },
      {
        facingAllIn: true,
        legal,
        heroShoveProfile: {
          handsObserved: 4,
          allInHands: 4,
          allInPct: 100,
          consecutiveAllIns: 4,
          isShoveSpamming: true,
          suspicionLevel: 'maniac',
        },
        mathAnchor: {
          handName: 'High Card',
          equityPct: 32,
          draws: [],
          boardTexture: 'preflop',
          baselineAction: 'fold',
        },
      }
    );
    expect(spewOverride.action).toBe('fold');
    expect(spewOverride.internalRead).toContain('Anti-spew guardrail');
  });
});
