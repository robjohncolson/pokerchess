import { describe, expect, it } from 'vitest';
import {
  __testHelperInspectAiCards,
  PokerTableSession,
} from '../src/engines/poker/table';
import { decideAlgorithmicPokerAction } from '../src/engines/poker/bot';
import { POKER_ARCHETYPE_LIST } from '../../shared/archetypes';
import type { CardCode } from '../../shared/types';

describe('poker table state machine & physical deck mode', () => {
  it('enforces Heads-Up blind/position rules and awaiting_hero_cards start', () => {
    const session = new PokerTableSession({
      dealMode: 'physical',
      numPlayers: 2,
      engine: 'algorithm',
      archetypes: ['nit'],
    });
    const st = session.getPublicState();
    expect(st.phase).toBe('awaiting_hero_cards');
    expect(st.pot).toBe(30); // SB 10 + BB 20
    expect(st.players[0].isDealer).toBe(true);
    expect(st.players[0].isSmallBlind).toBe(true);
    expect(st.players[1].isBigBlind).toBe(true);
  });

  it('rejects duplicate physical cards and silently remaps AI virtual card collisions', async () => {
    const session = new PokerTableSession({
      dealMode: 'physical',
      numPlayers: 2,
      engine: 'algorithm',
      archetypes: ['calling_station'],
    });

    await expect(session.submitPhysicalCards(['As', 'As'])).rejects.toThrow(/Duplicate/);

    await session.submitPhysicalCards(['As', 'Kh']);
    const afterPreflopHero = await session.submitHeroAction('call');

    // If station checked and we reached flop, force a collision test with AI's hidden virtual cards
    if (afterPreflopHero.phase === 'awaiting_flop') {
      const aiCardsBefore = __testHelperInspectAiCards(session)[0];
      expect(aiCardsBefore).toHaveLength(2);
      const collidingCard = aiCardsBefore[0];
      const fillerPool: CardCode[] = ['2c', '3d', '4h', '5s', '6c'];
      const used = new Set<CardCode>(['As', 'Kh', collidingCard]);
      const fillers = fillerPool.filter((c) => !used.has(c)).slice(0, 2);
      const flop: CardCode[] = [collidingCard, fillers[0], fillers[1]];

      const flopState = await session.submitPhysicalCards(flop);
      expect(flopState.communityCards).toEqual(flop);

      const aiCardsAfter = __testHelperInspectAiCards(session)[0];
      expect(aiCardsAfter).not.toContain(collidingCard);
      expect(aiCardsAfter[0]).not.toBe(aiCardsAfter[1]);
      // Ensure Hero cards never collided with AI
      expect(aiCardsAfter).not.toContain('As');
      expect(aiCardsAfter).not.toContain('Kh');
    }
  });

  it('handles 4-player blind & action order cleanly', async () => {
    const session = new PokerTableSession({
      dealMode: 'physical',
      numPlayers: 4,
      engine: 'algorithm',
    });
    const initial = session.getPublicState();
    expect(initial.players[0].positionLabel).toBe('BTN');
    expect(initial.players[1].positionLabel).toBe('SB');
    expect(initial.players[2].positionLabel).toBe('BB');
    expect(initial.players[3].positionLabel).toBe('UTG');

    const afterDeal = await session.submitPhysicalCards(['Ad', 'Qc']);
    // Either Hero acts or hand resolved if everyone folded to hero
    expect(['preflop', 'awaiting_flop', 'showdown']).toContain(afterDeal.phase);
    // Opponent hole cards must remain hidden until showdown
    if (afterDeal.phase !== 'showdown') {
      for (let i = 1; i < 4; i++) {
        expect(afterDeal.players[i].holeCards).toBeNull();
      }
    }
  });

  it('produces strictly legal actions across all 5 algorithmic archetypes', () => {
    const legal = {
      canFold: true,
      canCheck: false,
      canCall: true,
      callAmount: 40,
      canBet: false,
      canRaise: true,
      minRaiseTo: 80,
      maxBetTo: 500,
      potOddsPct: 29,
      spr: 5,
    };

    for (const arch of POKER_ARCHETYPE_LIST) {
      const dec = decideAlgorithmicPokerAction({
        archetype: arch,
        tiltLevel: arch === 'tilter' ? 75 : 10,
        holeCards: ['Ah', 'Th'],
        board: ['Jh', '9c', '3h'],
        street: 'flop',
        pot: 100,
        currentBet: 40,
        betThisStreet: 0,
        stack: 500,
        bigBlind: 20,
        numActiveOpponents: 1,
        inPosition: true,
        facingRaise: true,
        isPreflopAggressor: false,
        legal,
      });

      expect(['fold', 'call', 'raise', 'all_in']).toContain(dec.action);
      if (dec.action === 'raise' || dec.action === 'all_in') {
        expect(dec.raiseTo).toBeGreaterThanOrEqual(legal.minRaiseTo);
        expect(dec.raiseTo).toBeLessThanOrEqual(legal.maxBetTo);
      }
    }
  });
});
