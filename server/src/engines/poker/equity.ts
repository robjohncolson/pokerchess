import type { CardCode } from '../../../../shared/types.js';
import { remainingDeck, shuffleCards } from './deck.js';
import { evaluateHand, preflopStrength } from './evaluator.js';

export function computePotOddsPct(toCall: number, pot: number): number {
  if (toCall <= 0) return 0;
  return Math.round((toCall / (pot + toCall)) * 100);
}

export function computeSpr(effectiveStack: number, pot: number): number {
  if (pot <= 0) return 0;
  return Math.round((effectiveStack / pot) * 10) / 10;
}

/**
 * Fast Monte Carlo win + tie equity estimate in [0, 1].
 */
export function estimateEquity(
  hole: CardCode[],
  board: CardCode[],
  numOpponents: number,
  iterations = 420
): number {
  if (hole.length !== 2) return 0.5;
  const oppCount = Math.max(1, numOpponents);

  // Use quick analytical heuristic preflop for crisp multi-player speed
  if (board.length === 0) {
    const raw = preflopStrength(hole);
    // Multi-way adjustment
    return Math.max(0.08, Math.min(0.88, Math.pow(raw, 0.72 + (oppCount - 1) * 0.16)));
  }

  const used = new Set<CardCode>([...hole, ...board]);
  const pool = remainingDeck(used);
  const cardsNeededForBoard = Math.max(0, 5 - board.length);

  let equitySum = 0;
  for (let i = 0; i < iterations; i++) {
    const shuffled = shuffleCards(pool);
    let idx = 0;
    const simBoard = [...board];
    for (let b = 0; b < cardsNeededForBoard; b++) {
      simBoard.push(shuffled[idx++]);
    }

    const heroScore = evaluateHand([...hole, ...simBoard]).score;
    let beaten = false;
    let ties = 0;

    for (let o = 0; o < oppCount; o++) {
      const oh1 = shuffled[idx++];
      const oh2 = shuffled[idx++];
      if (!oh1 || !oh2) break;
      const oppScore = evaluateHand([oh1, oh2, ...simBoard]).score;
      if (oppScore > heroScore) {
        beaten = true;
        break;
      }
      if (oppScore === heroScore) {
        ties++;
      }
    }

    if (!beaten) {
      equitySum += 1 / (ties + 1);
    }
  }

  return Math.max(0, Math.min(1, equitySum / iterations));
}
