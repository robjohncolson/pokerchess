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

  it('defends premiums against preflop all-ins across all 5 archetypes', () => {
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
    const premiums: CardCode[][] = [
      ['As', 'Ad'],
      ['Ks', 'Kh'],
      ['Qs', 'Qh'],
      ['As', 'Kd'],
    ];

    for (const arch of POKER_ARCHETYPE_LIST) {
      for (const holeCards of premiums) {
        const dec = decideAlgorithmicPokerAction({
          archetype: arch,
          tiltLevel: 10,
          holeCards,
          board: [],
          street: 'preflop',
          pot: 1020,
          currentBet: 1000,
          betThisStreet: 20,
          stack: 980,
          bigBlind: 20,
          numActiveOpponents: 1,
          inPosition: false,
          facingRaise: true,
          isPreflopAggressor: false,
          legal,
          facingAllIn: true,
        });
        expect(dec.action).toBe('call');
      }
    }
  });

  it('adapts to shove-spamming by calling wide preflop and catching pairs postflop', () => {
    const maniacProfile = {
      handsObserved: 3,
      allInHands: 3,
      allInPct: 100,
      consecutiveAllIns: 3,
      isShoveSpamming: true,
      suspicionLevel: 'maniac' as const,
    };

    const preflopLegal = {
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

    for (const arch of ['bully', 'trapper', 'tilter', 'calling_station'] as const) {
      for (const holeCards of [
        ['7s', '7d'],
        ['As', '9d'],
        ['Ks', 'Jd'],
      ] as CardCode[][]) {
        const dec = decideAlgorithmicPokerAction({
          archetype: arch,
          tiltLevel: 20,
          holeCards,
          board: [],
          street: 'preflop',
          pot: 1020,
          currentBet: 1000,
          betThisStreet: 20,
          stack: 980,
          bigBlind: 20,
          numActiveOpponents: 1,
          inPosition: false,
          facingRaise: true,
          isPreflopAggressor: false,
          legal: preflopLegal,
          facingAllIn: true,
          heroShoveProfile: maniacProfile,
        });
        expect(dec.action).toBe('call');
      }
    }

    const flopLegal = {
      canFold: true,
      canCheck: false,
      canCall: true,
      callAmount: 900,
      canBet: false,
      canRaise: false,
      minRaiseTo: 900,
      maxBetTo: 900,
      potOddsPct: 47,
      spr: 0,
    };

    const postflopDec = decideAlgorithmicPokerAction({
      archetype: 'trapper',
      tiltLevel: 15,
      holeCards: ['Ah', '7c'],
      board: ['As', '9d', '2c'],
      street: 'flop',
      pot: 1000,
      currentBet: 900,
      betThisStreet: 0,
      stack: 900,
      bigBlind: 20,
      numActiveOpponents: 1,
      inPosition: false,
      facingRaise: true,
      isPreflopAggressor: false,
      legal: flopLegal,
      facingAllIn: true,
      heroShoveProfile: maniacProfile,
    });
    expect(postflopDec.action).toBe('call');
  });

  it('tracks hero shove pattern and recent hand summaries across serialize/deserialize', async () => {
    const session = new PokerTableSession({
      dealMode: 'digital',
      numPlayers: 2,
      engine: 'algorithm',
      archetypes: ['nit'],
    });

    await session.submitHeroAction('all_in');
    const afterHand1 = session.serialize();
    expect(afterHand1.heroAllInHandsCount).toBe(1);
    expect(afterHand1.heroConsecutiveAllIns).toBe(1);
    expect(afterHand1.recentHandSummaries).toHaveLength(1);
    expect(afterHand1.recentHandSummaries?.[0]).toContain('shoved ALL-IN');

    const restored = PokerTableSession.deserialize(afterHand1);
    const afterRestore = restored.serialize();
    expect(afterRestore.heroAllInHandsCount).toBe(1);
    expect(afterRestore.heroConsecutiveAllIns).toBe(1);
    expect(afterRestore.recentHandSummaries).toHaveLength(1);

    await restored.startNewHand();
    if (restored.getPublicState().actionSeat === 0) {
      await restored.submitHeroAction('all_in');
      const afterHand2 = restored.serialize();
      expect(afterHand2.heroAllInHandsCount).toBe(2);
      expect(afterHand2.heroConsecutiveAllIns).toBe(2);
      expect(afterHand2.recentHandSummaries).toHaveLength(2);
    }
  });

  it('calls ATo/K7o and folds 32o/72o vs maniac preflop shoves, and defends premiums 4-way', () => {
    const maniacProfile = {
      handsObserved: 3,
      allInHands: 3,
      allInPct: 100,
      consecutiveAllIns: 3,
      isShoveSpamming: true,
      suspicionLevel: 'maniac' as const,
    };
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

    for (const arch of POKER_ARCHETYPE_LIST) {
      for (const goodHand of [
        ['As', 'Td'],
        ['Ks', '7d'],
      ] as CardCode[][]) {
        const dec = decideAlgorithmicPokerAction({
          archetype: arch,
          tiltLevel: 15,
          holeCards: goodHand,
          board: [],
          street: 'preflop',
          pot: 1020,
          currentBet: 1000,
          betThisStreet: 20,
          stack: 980,
          bigBlind: 20,
          numActiveOpponents: 1,
          inPosition: false,
          facingRaise: true,
          isPreflopAggressor: false,
          legal,
          facingAllIn: true,
          heroShoveProfile: maniacProfile,
        });
        expect(dec.action).toBe('call');
      }

      for (const trashHand of [
        ['3s', '2d'],
        ['7s', '2d'],
      ] as CardCode[][]) {
        const dec = decideAlgorithmicPokerAction({
          archetype: arch,
          tiltLevel: 15,
          holeCards: trashHand,
          board: [],
          street: 'preflop',
          pot: 1020,
          currentBet: 1000,
          betThisStreet: 20,
          stack: 980,
          bigBlind: 20,
          numActiveOpponents: 1,
          inPosition: false,
          facingRaise: true,
          isPreflopAggressor: false,
          legal,
          facingAllIn: true,
          heroShoveProfile: maniacProfile,
        });
        expect(dec.action).toBe('fold');
      }

      // 4-player table facing a single shove: premiums still call cleanly
      for (const premium of [
        ['As', 'Ad'],
        ['Ks', 'Kh'],
        ['Qs', 'Qh'],
        ['As', 'Kd'],
      ] as CardCode[][]) {
        const dec = decideAlgorithmicPokerAction({
          archetype: arch,
          tiltLevel: 10,
          holeCards: premium,
          board: [],
          street: 'preflop',
          pot: 1030,
          currentBet: 1000,
          betThisStreet: 20,
          stack: 980,
          bigBlind: 20,
          numActiveOpponents: 3,
          allInOpponents: 1,
          playersBehind: 2,
          inPosition: false,
          facingRaise: true,
          isPreflopAggressor: false,
          legal,
          facingAllIn: true,
        });
        expect(dec.action).toBe('call');
      }
    }
  });

  it('does not reset heroConsecutiveAllIns when AI open-folds before Hero acts', async () => {
    const session = new PokerTableSession({
      dealMode: 'digital',
      numPlayers: 2,
      engine: 'algorithm',
      archetypes: ['nit'],
    });
    await session.submitHeroAction('all_in');
    const afterShove = session.serialize();
    expect(afterShove.heroConsecutiveAllIns).toBe(1);

    // Next hand: Nit may open-fold before Hero gets to act; streak must not drop to 0
    await session.startNewHand();
    const st = session.getPublicState();
    if (st.phase === 'showdown' && st.actionSeat === null) {
      expect(session.serialize().heroConsecutiveAllIns).toBe(1);
    }
  });
});
