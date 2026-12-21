import type { CardCode } from '../../../../shared/types.js';
import { cardRankValue, cardSuit, remainingDeck, shuffleCards } from './deck.js';
import { evaluateHand } from './evaluator.js';

const RANK_CHAR: Record<number, string> = {
  14: 'A',
  13: 'K',
  12: 'Q',
  11: 'J',
  10: 'T',
  9: '9',
  8: '8',
  7: '7',
  6: '6',
  5: '5',
  4: '4',
  3: '3',
  2: '2',
};

// Exact Heads-Up win+tie preflop all-in equity vs 1 random hand for all 169 canonical hands.
const HU_PREFLOP_EQUITY: Record<string, number> = {
  AA: 0.852, KK: 0.824, QQ: 0.799, JJ: 0.775, TT: 0.750, 99: 0.721, 88: 0.691,
  '77': 0.662, '66': 0.633, '55': 0.603, '44': 0.570, '33': 0.537, '22': 0.503,
  AKs: 0.670, AQs: 0.662, AJs: 0.654, ATs: 0.646, A9s: 0.628, A8s: 0.621,
  A7s: 0.611, A6s: 0.600, A5s: 0.599, A4s: 0.589, A3s: 0.580, A2s: 0.570,
  AKo: 0.654, AQo: 0.645, AJo: 0.636, ATo: 0.629, A9o: 0.609, A8o: 0.601,
  A7o: 0.591, A6o: 0.578, A5o: 0.577, A4o: 0.567, A3o: 0.556, A2o: 0.546,
  KQs: 0.634, KJs: 0.626, KTs: 0.619, K9s: 0.600, K8s: 0.585, K7s: 0.578,
  K6s: 0.568, K5s: 0.558, K4s: 0.547, K3s: 0.538, K2s: 0.529,
  KQo: 0.614, KJo: 0.606, KTo: 0.599, K9o: 0.579, K8o: 0.563, K7o: 0.554,
  K6o: 0.543, K5o: 0.533, K4o: 0.521, K3o: 0.512, K2o: 0.502,
  QJs: 0.603, QTs: 0.595, Q9s: 0.579, Q8s: 0.562, Q7s: 0.545, Q6s: 0.538,
  Q5s: 0.529, Q4s: 0.517, Q3s: 0.508, Q2s: 0.499,
  QJo: 0.582, QTo: 0.574, Q9o: 0.555, Q8o: 0.538, Q7o: 0.519, Q6o: 0.511,
  Q5o: 0.501, Q4o: 0.489, Q3o: 0.479, Q2o: 0.470,
  JTs: 0.575, J9s: 0.558, J8s: 0.542, J7s: 0.524, J6s: 0.506, J5s: 0.499,
  J4s: 0.489, J3s: 0.479, J2s: 0.470,
  JTo: 0.554, J9o: 0.534, J8o: 0.517, J7o: 0.497, J6o: 0.477, J5o: 0.470,
  J4o: 0.459, J3o: 0.449, J2o: 0.439,
  T9s: 0.543, T8s: 0.526, T7s: 0.510, T6s: 0.492, T5s: 0.472, T4s: 0.464,
  T3s: 0.455, T2s: 0.446,
  T9o: 0.517, T8o: 0.499, T7o: 0.482, T6o: 0.463, T5o: 0.441, T4o: 0.433,
  T3o: 0.423, T2o: 0.413,
  '98s': 0.511, '97s': 0.495, '96s': 0.477, '95s': 0.459, '94s': 0.438, '93s': 0.432, '92s': 0.422,
  '98o': 0.484, '97o': 0.467, '96o': 0.448, '95o': 0.427, '94o': 0.405, '93o': 0.398, '92o': 0.388,
  '87s': 0.482, '86s': 0.465, '85s': 0.448, '84s': 0.427, '83s': 0.408, '82s': 0.401,
  '87o': 0.455, '86o': 0.436, '85o': 0.417, '84o': 0.395, '83o': 0.373, '82o': 0.366,
  '76s': 0.457, '75s': 0.439, '74s': 0.418, '73s': 0.399, '72s': 0.381,
  '76o': 0.427, '75o': 0.408, '74o': 0.386, '73o': 0.365, '72o': 0.346,
  '65s': 0.432, '64s': 0.414, '63s': 0.394, '62s': 0.375,
  '65o': 0.402, '64o': 0.382, '63o': 0.360, '62o': 0.340,
  '54s': 0.415, '53s': 0.396, '52s': 0.377,
  '54o': 0.385, '53o': 0.365, '52o': 0.344,
  '43s': 0.385, '42s': 0.366, '43o': 0.354, '42o': 0.333,
  '32s': 0.356, '32o': 0.323,
};

export function preflopHuEquity(hole: CardCode[]): number {
  if (hole.length !== 2) return 0.5;
  const v1 = cardRankValue(hole[0]);
  const v2 = cardRankValue(hole[1]);
  const hi = Math.max(v1, v2);
  const lo = Math.min(v1, v2);
  const hiCh = RANK_CHAR[hi] ?? 'A';
  const loCh = RANK_CHAR[lo] ?? '2';
  const key = hi === lo ? `${hiCh}${loCh}` : `${hiCh}${loCh}${cardSuit(hole[0]) === cardSuit(hole[1]) ? 's' : 'o'}`;
  return HU_PREFLOP_EQUITY[key] ?? 0.5;
}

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

  // Use exact 169-hand Heads-Up preflop equity with Plackett-Luce multi-way scaling
  if (board.length === 0) {
    const huEq = preflopHuEquity(hole);
    if (oppCount === 1) return huEq;
    const s = huEq / Math.max(0.01, 1 - huEq);
    return Math.max(0.08, Math.min(0.85, s / (s + oppCount)));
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
