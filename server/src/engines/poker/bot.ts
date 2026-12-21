import type {
  CardCode,
  LegalPokerActions,
  OpponentHudStats,
  PokerActionType,
  PokerArchetypeId,
  PokerStreet,
} from '../../../../shared/types.js';
import { analyzeDrawsAndTexture, evaluateHand, preflopStrength } from './evaluator.js';
import { estimateEquity } from './equity.js';

export interface HeroShoveProfile {
  handsObserved: number;
  allInHands: number;
  allInPct: number;
  consecutiveAllIns: number;
  isShoveSpamming: boolean;
  suspicionLevel: 'none' | 'elevated' | 'maniac';
}

export interface PokerBotContext {
  archetype: PokerArchetypeId;
  tiltLevel: number; // 0..100
  holeCards: CardCode[];
  board: CardCode[];
  street: PokerStreet;
  pot: number;
  currentBet: number;
  betThisStreet: number;
  stack: number;
  bigBlind: number;
  numActiveOpponents: number;
  inPosition: boolean;
  facingRaise: boolean;
  isPreflopAggressor: boolean;
  legal: LegalPokerActions;
  heroHud?: OpponentHudStats;
  facingAllIn?: boolean;
  heroShoveProfile?: HeroShoveProfile;
}

export interface PokerBotDecision {
  action: PokerActionType;
  raiseTo?: number; // total bet this street when betting/raising/all_in
  tableTalk?: string;
  internalRead: string;
  equity: number;
  handName: string;
  draws: string[];
  boardTexture: string;
}

function clampRaise(target: number, legal: LegalPokerActions): number {
  const rounded = Math.max(legal.minRaiseTo, Math.round(target / 5) * 5);
  return Math.min(legal.maxBetTo, rounded);
}

function pickLine(lines: string[], probability: number): string | undefined {
  if (Math.random() > probability) return undefined;
  return lines[Math.floor(Math.random() * lines.length)];
}

export function decideAlgorithmicPokerAction(ctx: PokerBotContext): PokerBotDecision {
  const {
    archetype,
    tiltLevel,
    holeCards,
    board,
    street,
    pot,
    currentBet,
    betThisStreet,
    bigBlind,
    numActiveOpponents,
    inPosition,
    legal,
    heroHud,
  } = ctx;

  const evalInfo = evaluateHand([...holeCards, ...board]);
  const texture = analyzeDrawsAndTexture(holeCards, board);
  const equity = estimateEquity(
    holeCards,
    board,
    numActiveOpponents,
    street === 'preflop' ? 0 : 280
  );
  const pfStr = preflopStrength(holeCards);
  const strength = street === 'preflop' ? pfStr : equity;

  const hasDraw = texture.hasFlushDraw || texture.hasOesd;
  const potOdds = legal.callAmount > 0 ? legal.callAmount / Math.max(1, pot + legal.callAmount) : 0;
  const effectiveTilt = archetype === 'tilter' ? tiltLevel : Math.min(20, tiltLevel * 0.35);
  const tilted = effectiveTilt >= 45;
  const facingAllIn = Boolean(
    ctx.facingAllIn || (legal.callAmount > 0 && legal.callAmount >= ctx.stack * 0.65)
  );
  const suspicion = ctx.heroShoveProfile?.suspicionLevel ?? 'none';

  // Dynamic Hero read adjustments
  const heroFoldsLots = (heroHud?.handsPlayed ?? 0) >= 4 && (heroHud?.foldToBetPct ?? 50) >= 60;
  const heroLoose = (heroHud?.handsPlayed ?? 0) >= 4 && (heroHud?.vpipPct ?? 30) >= 55;

  const rand = Math.random();
  let action: PokerActionType = legal.canCheck ? 'check' : 'fold';
  let raiseTo: number | undefined;
  let internalRead = `Holding ${evalInfo.description} (~${Math.round(equity * 100)}% eq).`;
  let tableTalk: string | undefined;

  const chooseBetSize = (fraction: number): number => {
    const raw = currentBet + Math.max(bigBlind, pot * fraction);
    return clampRaise(raw, legal);
  };

  const tryRaiseOrCall = (target: number, fallback: PokerActionType = 'call') => {
    if (legal.canBet || legal.canRaise) {
      const sized = clampRaise(target, legal);
      if (sized >= legal.maxBetTo) {
        action = 'all_in';
        raiseTo = legal.maxBetTo;
      } else {
        action = legal.canBet ? 'bet' : 'raise';
        raiseTo = sized;
      }
    } else if (legal.canCall && fallback === 'call') {
      action = 'call';
    } else if (legal.canCheck) {
      action = 'check';
    } else {
      action = 'fold';
    }
  };

  if (street === 'preflop' && facingAllIn && legal.canCall) {
    let callThreshold: number;
    switch (archetype) {
      case 'nit':
        callThreshold = 0.54;
        break;
      case 'trapper':
        callThreshold = 0.48;
        break;
      case 'tilter':
        callThreshold = tilted ? 0.32 : 0.48;
        break;
      case 'bully':
        callThreshold = 0.44;
        break;
      case 'calling_station':
        callThreshold = 0.34;
        break;
    }

    if (suspicion === 'elevated') {
      callThreshold = Math.max(archetype === 'nit' ? 0.4 : 0.24, callThreshold - 0.14);
    } else if (suspicion === 'maniac') {
      callThreshold = Math.max(archetype === 'nit' ? 0.32 : 0.2, callThreshold - 0.2);
    }
    if (potOdds <= 0.33) {
      callThreshold = Math.max(0.18, callThreshold - 0.1);
    }

    const eqEdge = suspicion === 'maniac' ? -0.03 : suspicion === 'elevated' ? 0.01 : 0.06;
    if (pfStr >= callThreshold || equity >= potOdds + eqEdge) {
      action = 'call';
      internalRead =
        suspicion !== 'none'
          ? `Hero is shoving repeatedly (${suspicion}); calling wide to punish with ${evalInfo.description} (~${Math.round(equity * 100)}% eq).`
          : `Calling preflop all-in with ${evalInfo.description} (~${Math.round(equity * 100)}% eq vs ${Math.round(potOdds * 100)}% pot odds).`;
      tableTalk =
        suspicion !== 'none'
          ? pickLine(
              [
                'All-in again? I’m calling you down.',
                'You can’t shove every hand and expect folds.',
                'Enough shoving — I call.',
              ],
              0.75
            )
          : pickLine(['Let’s race then.', 'I have to call that here.', 'Alright, let’s see them.'], 0.35);
    } else {
      action = 'fold';
      internalRead = `Folding weak holding (${evalInfo.description}) to preflop all-in (below ${Math.round(callThreshold * 100)}% threshold).`;
      tableTalk = pickLine(['Take it this time.', 'Not enough to call it off.'], 0.25);
    }
  } else if (street === 'preflop') {
    const facingOpen = legal.callAmount > bigBlind;
    const isUnopened = legal.canCheck || currentBet <= bigBlind;

    switch (archetype) {
      case 'bully': {
        if (isUnopened) {
          if (pfStr >= 0.28 || (inPosition && rand < 0.78)) {
            tryRaiseOrCall(bigBlind * (2.8 + (heroFoldsLots ? 0.6 : 0)));
            internalRead = 'Bully opening wide to pressure blinds.';
            tableTalk = pickLine(['Let’s play a real pot.', 'You defending that blind?'], 0.28);
          } else {
            action = legal.canCheck ? 'check' : 'fold';
          }
        } else {
          if (pfStr >= 0.56 || (rand < 0.34 && pfStr >= 0.34)) {
            tryRaiseOrCall(currentBet * 3.1);
            internalRead = 'Bully 3-betting aggressively for fold equity.';
            tableTalk = pickLine(['Too small, let’s bump it up.', 'Fold equity looks tasty here.'], 0.35);
          } else if (pfStr >= 0.32 || potOdds < 0.24) {
            action = 'call';
            internalRead = 'Bully floating wide to steal postflop.';
          } else {
            action = legal.canCheck ? 'check' : 'fold';
          }
        }
        break;
      }
      case 'nit': {
        if (facingOpen) {
          if (pfStr >= 0.72) {
            tryRaiseOrCall(currentBet * 3);
            internalRead = 'Nit 3-betting strictly premium strength.';
          } else if (pfStr >= 0.56) {
            action = 'call';
            internalRead = 'Nit flatting a strong hand cautiously.';
          } else {
            action = 'fold';
            internalRead = 'Nit avoiding marginal preflop risk.';
            tableTalk = pickLine(['Too rich for me.', 'I’ll wait for a cleaner spot.'], 0.2);
          }
        } else {
          if (pfStr >= 0.52) {
            tryRaiseOrCall(bigBlind * 2.5);
            internalRead = 'Nit opening a tight top range.';
          } else if (legal.canCheck) {
            action = 'check';
          } else {
            action = 'fold';
          }
        }
        break;
      }
      case 'calling_station': {
        if (pfStr >= 0.78 && rand < 0.55) {
          tryRaiseOrCall(currentBet > 0 ? currentBet * 2.6 : bigBlind * 2.5);
          internalRead = 'Station waking up with a monster.';
        } else if (pfStr >= 0.25 || potOdds <= 0.34 || !facingOpen) {
          action = legal.canCheck ? 'check' : 'call';
          internalRead = 'Station calling to see a flop.';
          tableTalk = pickLine(['I’ll take a peek.', 'Hard to fold suited cards.'], 0.22);
        } else {
          action = legal.canCheck ? 'check' : 'fold';
        }
        break;
      }
      case 'trapper': {
        if (pfStr >= 0.74 && rand < 0.55 && !isUnopened) {
          action = 'call';
          internalRead = 'Trapper disguising a premium hand with a flat call.';
          tableTalk = pickLine(['Just a call.', 'Let’s see what develops.'], 0.25);
        } else if (pfStr >= 0.45 && isUnopened) {
          tryRaiseOrCall(bigBlind * 2.3);
          internalRead = 'Trapper mixing a balanced small open.';
        } else if (pfStr >= 0.36 && potOdds <= 0.32) {
          action = legal.canCheck ? 'check' : 'call';
          internalRead = 'Trapper peeling to realize implied odds.';
        } else {
          action = legal.canCheck ? 'check' : 'fold';
        }
        break;
      }
      case 'tilter': {
        if (tilted) {
          if (pfStr >= 0.42 || rand < 0.45) {
            tryRaiseOrCall(currentBet > 0 ? currentBet * 3.4 : bigBlind * 3.5);
            internalRead = 'Tilter escalating emotionally after recent losses.';
            tableTalk = pickLine(['Enough folding. Let’s go.', 'Stop trying to push me around.'], 0.5);
          } else if (pfStr >= 0.22 || !legal.canCheck) {
            action = legal.canCheck ? 'check' : 'call';
            internalRead = 'Tilter refusing to let go preflop.';
          }
        } else {
          // Calm TAG baseline before tilt hits
          if (pfStr >= 0.62) {
            tryRaiseOrCall(currentBet > 0 ? currentBet * 2.9 : bigBlind * 2.6);
          } else if (pfStr >= 0.42 && !facingOpen) {
            tryRaiseOrCall(bigBlind * 2.4);
          } else if (pfStr >= 0.38 && potOdds <= 0.28) {
            action = legal.canCheck ? 'check' : 'call';
          } else {
            action = legal.canCheck ? 'check' : 'fold';
          }
        }
        break;
      }
    }
  } else if (facingAllIn && legal.canCall) {
    let requiredEquity: number;
    switch (archetype) {
      case 'nit':
        requiredEquity = potOdds + 0.06;
        break;
      case 'trapper':
        requiredEquity = potOdds + 0.01;
        break;
      case 'bully':
        requiredEquity = potOdds - 0.01;
        break;
      case 'tilter':
        requiredEquity = tilted ? potOdds - 0.1 : potOdds + 0.01;
        break;
      case 'calling_station':
        requiredEquity = potOdds - 0.1;
        break;
    }

    if (suspicion === 'elevated') requiredEquity -= 0.08;
    else if (suspicion === 'maniac') requiredEquity -= 0.14;
    requiredEquity = Math.max(0.24, Math.min(0.62, requiredEquity));

    const pairCatch =
      evalInfo.category >= 1 &&
      (suspicion === 'maniac' ||
        (suspicion === 'elevated' && equity >= 0.42) ||
        archetype === 'calling_station');
    const strongDrawCatch =
      hasDraw && equity >= potOdds - (suspicion !== 'none' ? 0.08 : 0.03);

    if (equity >= requiredEquity || pairCatch || strongDrawCatch) {
      action = 'call';
      internalRead =
        suspicion !== 'none'
          ? `Calling postflop all-in against shove-spam (${suspicion}) with ${evalInfo.description} (~${Math.round(equity * 100)}% eq).`
          : `Calling postflop all-in with ${evalInfo.description} (~${Math.round(equity * 100)}% eq vs ${Math.round(potOdds * 100)}% pot odds).`;
      tableTalk =
        suspicion !== 'none'
          ? pickLine(
              [
                'All-in again? I’m calling you down.',
                'Can’t push me off every hand — call.',
                'I’ve seen this shove before. Call.',
              ],
              0.75
            )
          : pickLine(['Too much equity to fold — call.', 'Alright, show me.'], 0.35);
    } else {
      action = 'fold';
      internalRead = `Folding ${evalInfo.description} (~${Math.round(equity * 100)}% eq) to postflop all-in (needed ~${Math.round(requiredEquity * 100)}%).`;
      tableTalk = pickLine(['Too steep for me here.', 'Good shove, you got it.'], 0.25);
    }
  } else {
    // Postflop logic
    const facingBet = legal.callAmount > 0;
    const betSizeSmall = chooseBetSize(0.38);
    const betSizeMed = chooseBetSize(0.62);
    const betSizeBig = chooseBetSize(0.92);

    switch (archetype) {
      case 'bully': {
        if (!facingBet) {
          if (strength >= 0.66 || (rand < (heroFoldsLots ? 0.78 : 0.62)) || hasDraw) {
            tryRaiseOrCall(street === 'river' ? betSizeBig : betSizeMed);
            internalRead = strength >= 0.66 ? 'Bully value-betting big.' : 'Bully applying pressure with air/draw.';
            tableTalk = pickLine(['How much do you like your hand?', 'I can do this all night.', 'Big bet, tough spot.'], 0.32);
          } else {
            action = 'check';
          }
        } else {
          if (strength >= 0.76) {
            tryRaiseOrCall(currentBet + pot * 0.8);
            internalRead = 'Bully raising aggressively for value.';
          } else if ((hasDraw && rand < 0.45) || (rand < 0.22 && street !== 'river')) {
            tryRaiseOrCall(currentBet + pot * 0.75);
            internalRead = 'Bully bluff-raising to force a fold.';
            tableTalk = pickLine(['Doesn’t look like you want this pot.'], 0.35);
          } else if (equity >= potOdds - 0.04 || hasDraw) {
            action = 'call';
            internalRead = 'Bully floating to fight on later streets.';
          } else {
            action = 'fold';
            internalRead = 'Bully finally releasing a weak holding to heavy resistance.';
          }
        }
        break;
      }
      case 'nit': {
        if (!facingBet) {
          if (strength >= 0.68) {
            tryRaiseOrCall(betSizeMed);
            internalRead = 'Nit betting strictly strong value.';
          } else if (strength >= 0.56 && texture.boardTexture === 'dry' && rand < 0.45) {
            tryRaiseOrCall(betSizeSmall);
            internalRead = 'Nit taking a cautious stab on a dry board.';
          } else {
            action = 'check';
            internalRead = 'Nit checking to keep the pot small.';
          }
        } else {
          if (strength >= 0.82) {
            tryRaiseOrCall(currentBet + pot * 0.7);
            internalRead = 'Nit raising only with near-nutted strength.';
            tableTalk = pickLine(['I have a very strong hand here.'], 0.28);
          } else if (strength >= Math.max(0.45, potOdds + 0.08) || (hasDraw && potOdds <= 0.24)) {
            action = 'call';
            internalRead = 'Nit calling carefully with clear equity.';
          } else {
            action = 'fold';
            internalRead = 'Nit folding safely under bet pressure.';
            tableTalk = pickLine(['Not worth the gamble.', 'You probably have it.'], 0.2);
          }
        }
        break;
      }
      case 'calling_station': {
        if (!facingBet) {
          if (strength >= 0.8 && rand < 0.7) {
            tryRaiseOrCall(betSizeSmall);
            internalRead = 'Station finally betting a monster.';
          } else {
            action = 'check';
            internalRead = 'Station checking passively.';
          }
        } else {
          if (strength >= 0.88) {
            tryRaiseOrCall(currentBet + pot * 0.75);
            internalRead = 'Station raising with a massive hand — huge danger tell.';
          } else if (evalInfo.category >= 1 || hasDraw || equity >= 0.26 || rand < 0.22) {
            action = 'call';
            internalRead = 'Station refusing to fold any piece or curiosity card.';
            tableTalk = pickLine(['Show me.', 'Feels like you might be bluffing.'], 0.24);
          } else {
            action = 'fold';
            internalRead = 'Station gave up with complete air.';
          }
        }
        break;
      }
      case 'trapper': {
        if (!facingBet) {
          if (strength >= 0.78 && street !== 'river' && rand < 0.72) {
            action = 'check';
            internalRead = 'Trapper slow-playing a monster to induce bluffs.';
            tableTalk = pickLine(['Check to you.', 'Go ahead, tell me a story.'], 0.28);
          } else if (strength >= 0.72 && street === 'river') {
            tryRaiseOrCall(betSizeBig);
            internalRead = 'Trapper springing the river trap for value.';
          } else if (strength < 0.35 && inPosition && rand < 0.42) {
            tryRaiseOrCall(betSizeSmall);
            internalRead = 'Trapper stabbing after weakness.';
          } else {
            action = 'check';
          }
        } else {
          if (strength >= 0.84 && street === 'river') {
            tryRaiseOrCall(currentBet + pot * 0.95);
            internalRead = 'Trapper unleashing a polarized river raise.';
            tableTalk = pickLine(['Trap sprung.'], 0.4);
          } else if (strength >= 0.82 && street !== 'river' && rand < 0.65) {
            action = 'call';
            internalRead = 'Trapper flatting a huge hand to disguise strength.';
          } else if (equity >= potOdds - 0.05 || hasDraw || (heroLoose && strength >= 0.4)) {
            action = 'call';
            internalRead = 'Trapper floating patiently in position.';
          } else {
            action = 'fold';
          }
        }
        break;
      }
      case 'tilter': {
        if (!facingBet) {
          if (tilted) {
            if (strength >= 0.45 || rand < 0.68) {
              tryRaiseOrCall(betSizeBig);
              internalRead = 'Tilter firing oversized bets out of frustration.';
              tableTalk = pickLine(['Let’s see if you call this.', 'Sick of running bad.'], 0.45);
            } else {
              action = 'check';
            }
          } else {
            if (strength >= 0.6) {
              tryRaiseOrCall(betSizeMed);
            } else if (hasDraw && rand < 0.45) {
              tryRaiseOrCall(betSizeSmall);
            } else {
              action = 'check';
            }
          }
        } else {
          if (tilted) {
            if (strength >= 0.62 || rand < 0.32) {
              tryRaiseOrCall(currentBet + pot * 0.9);
              internalRead = 'Tilter stubbornly escalating the pot.';
              tableTalk = pickLine(['Not folding to you again!', 'Sure, sure, you always have it.'], 0.5);
            } else if (equity >= 0.18 || hasDraw || rand < 0.48) {
              action = 'call';
              internalRead = 'Tilter making a frustrated hero-call.';
            } else {
              action = 'fold';
            }
          } else {
            if (strength >= 0.78) {
              tryRaiseOrCall(currentBet + pot * 0.65);
            } else if (equity >= potOdds || hasDraw) {
              action = 'call';
            } else {
              action = 'fold';
            }
          }
        }
        break;
      }
    }
  }

  // Enforce strict legality fallback (re-widen type since closure mutated `action`)
  let finalAction = action as PokerActionType;
  if (finalAction === 'fold' && legal.canCheck) finalAction = 'check';
  if (finalAction === 'check' && !legal.canCheck) finalAction = legal.canCall ? 'call' : 'fold';
  if (finalAction === 'call' && !legal.canCall) finalAction = legal.canCheck ? 'check' : 'fold';
  if ((finalAction === 'bet' || finalAction === 'raise') && (!legal.canBet && !legal.canRaise)) {
    finalAction = legal.canCall ? 'call' : legal.canCheck ? 'check' : 'fold';
    raiseTo = undefined;
  }
  if (finalAction === 'all_in') {
    raiseTo = legal.maxBetTo;
  }
  if (raiseTo !== undefined && raiseTo < betThisStreet) {
    raiseTo = legal.minRaiseTo;
  }

  return {
    action: finalAction,
    raiseTo,
    tableTalk,
    internalRead,
    equity,
    handName: evalInfo.categoryName,
    draws: texture.draws,
    boardTexture: texture.boardTexture,
  };
}
