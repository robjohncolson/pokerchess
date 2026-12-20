import type { CardCode } from '../../../../shared/types.js';
import { cardRankValue, cardSuit, RANK_VALUE } from './deck.js';

export interface EvaluatedHand {
  category: number; // 0 High Card .. 8 Straight Flush
  categoryName: string;
  score: number; // higher is strictly better; ties share identical score
  bestFive: CardCode[];
  description: string;
}

const CATEGORY_NAMES = [
  'High Card',
  'Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
] as const;

const RANK_SINGULAR: Record<number, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const RANK_PLURAL: Record<number, string> = {
  2: '2s',
  3: '3s',
  4: '4s',
  5: '5s',
  6: '6s',
  7: '7s',
  8: '8s',
  9: '9s',
  10: '10s',
  11: 'Js',
  12: 'Qs',
  13: 'Ks',
  14: 'As',
};

function packScore(category: number, tiebreakers: number[]): number {
  let score = category;
  for (let i = 0; i < 5; i++) {
    score = score * 15 + (tiebreakers[i] ?? 0);
  }
  return score;
}

function getStraightHigh(uniqueDescRanks: number[]): number {
  if (uniqueDescRanks.length < 5) return 0;
  for (let i = 0; i <= uniqueDescRanks.length - 5; i++) {
    if (uniqueDescRanks[i] - uniqueDescRanks[i + 4] === 4) {
      return uniqueDescRanks[i];
    }
  }
  // Wheel straight A-5-4-3-2
  if (
    uniqueDescRanks.includes(14) &&
    uniqueDescRanks.includes(5) &&
    uniqueDescRanks.includes(4) &&
    uniqueDescRanks.includes(3) &&
    uniqueDescRanks.includes(2)
  ) {
    return 5;
  }
  return 0;
}

function evaluateFive(cards: CardCode[]): EvaluatedHand {
  const ranks = cards.map(cardRankValue).sort((a, b) => b - a);
  const suits = cards.map(cardSuit);
  const isFlush = suits.every((s) => s === suits[0]);

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);

  const uniqueDesc = [...counts.keys()].sort((a, b) => b - a);
  const straightHigh = getStraightHigh(uniqueDesc);

  const groups = [...counts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  if (isFlush && straightHigh > 0) {
    const isRoyal = straightHigh === 14;
    return {
      category: 8,
      categoryName: isRoyal ? 'Royal Flush' : 'Straight Flush',
      score: packScore(8, [straightHigh]),
      bestFive: [...cards],
      description: isRoyal ? 'Royal Flush' : `Straight Flush, ${RANK_SINGULAR[straightHigh]}-high`,
    };
  }

  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = groups[1][0];
    return {
      category: 7,
      categoryName: 'Four of a Kind',
      score: packScore(7, [quad, kicker]),
      bestFive: [...cards],
      description: `Four of a Kind, ${RANK_PLURAL[quad]}`,
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const trips = groups[0][0];
    const pair = groups[1][0];
    return {
      category: 6,
      categoryName: 'Full House',
      score: packScore(6, [trips, pair]),
      bestFive: [...cards],
      description: `Full House, ${RANK_PLURAL[trips]} over ${RANK_PLURAL[pair]}`,
    };
  }

  if (isFlush) {
    return {
      category: 5,
      categoryName: 'Flush',
      score: packScore(5, ranks),
      bestFive: [...cards],
      description: `Flush, ${RANK_SINGULAR[ranks[0]]}-high`,
    };
  }

  if (straightHigh > 0) {
    return {
      category: 4,
      categoryName: 'Straight',
      score: packScore(4, [straightHigh]),
      bestFive: [...cards],
      description: `Straight, ${RANK_SINGULAR[straightHigh]}-high`,
    };
  }

  if (groups[0][1] === 3) {
    const trips = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      category: 3,
      categoryName: 'Three of a Kind',
      score: packScore(3, [trips, ...kickers]),
      bestFive: [...cards],
      description: `Three of a Kind, ${RANK_PLURAL[trips]}`,
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highPair = Math.max(groups[0][0], groups[1][0]);
    const lowPair = Math.min(groups[0][0], groups[1][0]);
    const kicker = groups[2][0];
    return {
      category: 2,
      categoryName: 'Two Pair',
      score: packScore(2, [highPair, lowPair, kicker]),
      bestFive: [...cards],
      description: `Two Pair, ${RANK_PLURAL[highPair]} and ${RANK_PLURAL[lowPair]}`,
    };
  }

  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      category: 1,
      categoryName: 'Pair',
      score: packScore(1, [pair, ...kickers]),
      bestFive: [...cards],
      description: `Pair of ${RANK_PLURAL[pair]}`,
    };
  }

  return {
    category: 0,
    categoryName: CATEGORY_NAMES[0],
    score: packScore(0, ranks),
    bestFive: [...cards],
    description: `${RANK_SINGULAR[ranks[0]]}-high`,
  };
}

export function evaluateHand(cards: CardCode[]): EvaluatedHand {
  if (cards.length < 5) {
    // Graceful preflop/partial evaluation summary
    const sorted = [...cards].sort((a, b) => cardRankValue(b) - cardRankValue(a));
    if (sorted.length === 2 && cardRankValue(sorted[0]) === cardRankValue(sorted[1])) {
      const r = cardRankValue(sorted[0]);
      return {
        category: 1,
        categoryName: 'Pocket Pair',
        score: packScore(1, [r]),
        bestFive: sorted,
        description: `Pocket ${RANK_PLURAL[r]}`,
      };
    }
    const r0 = sorted[0] ? cardRankValue(sorted[0]) : 2;
    return {
      category: 0,
      categoryName: 'High Card',
      score: packScore(0, sorted.map(cardRankValue)),
      bestFive: sorted,
      description: `${RANK_SINGULAR[r0]}-high`,
    };
  }

  if (cards.length === 5) {
    return evaluateFive(cards);
  }

  let best: EvaluatedHand | null = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const candidate = evaluateFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || candidate.score > best.score) {
              best = candidate;
            }
          }
        }
      }
    }
  }
  return best!;
}

/**
 * Chen-inspired normalized preflop strength score in [0, 1].
 */
export function preflopStrength(hole: CardCode[]): number {
  if (hole.length !== 2) return 0.3;
  const r1 = Math.max(cardRankValue(hole[0]), cardRankValue(hole[1]));
  const r2 = Math.min(cardRankValue(hole[0]), cardRankValue(hole[1]));
  const suited = cardSuit(hole[0]) === cardSuit(hole[1]);
  const paired = r1 === r2;
  const gap = r1 - r2 - 1;

  const baseMap: Record<number, number> = {
    14: 10,
    13: 8,
    12: 7,
    11: 6,
    10: 5,
    9: 4.5,
    8: 4,
    7: 3.5,
    6: 3,
    5: 2.5,
    4: 2,
    3: 1.5,
    2: 1,
  };

  let score = baseMap[r1] ?? 1;
  if (paired) {
    score = Math.max(5, score * 2);
  } else {
    if (suited) score += 2;
    if (gap === 1) score -= 1;
    else if (gap === 2) score -= 2;
    else if (gap === 3) score -= 4;
    else if (gap >= 4) score -= 5;
    if (r1 < 12 && gap <= 1) score += 1;
    if (r1 === 14 && r2 <= 5) score += 0.5; // wheel potential
  }

  // Rough normalization: 27o ~ -3, AA = 20
  return Math.max(0.03, Math.min(1, (score + 2) / 22));
}

export interface DrawAndTextureReport {
  hasFlushDraw: boolean;
  hasOesd: boolean;
  hasGutshot: boolean;
  hasOvercards: boolean;
  draws: string[];
  boardTexture: 'preflop' | 'dry' | 'medium' | 'wet';
  isPairedBoard: boolean;
}

export function analyzeDrawsAndTexture(hole: CardCode[], board: CardCode[]): DrawAndTextureReport {
  if (board.length === 0) {
    return {
      hasFlushDraw: false,
      hasOesd: false,
      hasGutshot: false,
      hasOvercards: false,
      draws: [],
      boardTexture: 'preflop',
      isPairedBoard: false,
    };
  }

  const all = [...hole, ...board];
  const draws: string[] = [];

  // Flush draw (exactly 4 of a suit with hole contributing at least 1, when board < 5)
  let hasFlushDraw = false;
  if (board.length < 5) {
    const suitCounts = new Map<string, number>();
    for (const c of all) suitCounts.set(cardSuit(c), (suitCounts.get(cardSuit(c)) ?? 0) + 1);
    for (const [suit, cnt] of suitCounts.entries()) {
      if (cnt === 4 && hole.some((c) => cardSuit(c) === suit)) {
        hasFlushDraw = true;
        draws.push('Flush Draw');
        break;
      }
    }
  }

  // Straight draws (OESD vs Gutshot)
  let hasOesd = false;
  let hasGutshot = false;
  if (board.length < 5) {
    const uniqueRanks = new Set(all.map(cardRankValue));
    if (uniqueRanks.has(14)) uniqueRanks.add(1);
    let bestWindow = 0;
    let isOpenEnded = false;
    for (let low = 1; low <= 10; low++) {
      let present = 0;
      for (let r = low; r < low + 5; r++) {
        if (uniqueRanks.has(r)) present++;
      }
      if (present === 4) {
        bestWindow = 4;
        // Open-ended if neither end is missing (i.e. missing card is an end, not inside)
        const lowMissing = !uniqueRanks.has(low);
        const highMissing = !uniqueRanks.has(low + 4);
        if ((lowMissing && low > 1) || (highMissing && low + 4 < 14)) {
          isOpenEnded = true;
        }
      }
    }
    if (bestWindow === 4) {
      if (isOpenEnded) {
        // Count how many 4-in-a-row windows exist without wheel cap
        const sorted = [...uniqueRanks].sort((a, b) => a - b);
        let fourConsec = false;
        for (let i = 0; i <= sorted.length - 4; i++) {
          if (sorted[i + 3] - sorted[i] === 3 && sorted[i] >= 2 && sorted[i + 3] <= 13) {
            fourConsec = true;
          }
        }
        if (fourConsec) {
          hasOesd = true;
          draws.push('Open-Ended Straight Draw');
        } else {
          hasGutshot = true;
          draws.push('Gutshot Straight Draw');
        }
      } else {
        hasGutshot = true;
        draws.push('Gutshot Straight Draw');
      }
    }
  }

  const maxBoardRank = Math.max(...board.map(cardRankValue));
  const hasOvercards =
    hole.length === 2 && hole.every((c) => cardRankValue(c) > maxBoardRank);
  if (hasOvercards && board.length === 3) {
    draws.push('Two Overcards');
  }

  // Board texture
  const boardSuits = new Map<string, number>();
  const boardRanks = new Map<number, number>();
  for (const c of board) {
    boardSuits.set(cardSuit(c), (boardSuits.get(cardSuit(c)) ?? 0) + 1);
    boardRanks.set(cardRankValue(c), (boardRanks.get(cardRankValue(c)) ?? 0) + 1);
  }
  const maxSuit = Math.max(...boardSuits.values());
  const isPairedBoard = [...boardRanks.values()].some((cnt) => cnt >= 2);
  const bVals = [...boardRanks.keys()].sort((a, b) => a - b);
  let connectedness = 0;
  for (let i = 0; i < bVals.length - 1; i++) {
    const gap = bVals[i + 1] - bVals[i];
    if (gap <= 2) connectedness++;
  }

  let wetnessPoints = connectedness;
  if (maxSuit >= 3) wetnessPoints += 2;
  else if (maxSuit === 2) wetnessPoints += 1;
  if (bVals.some((v) => v >= RANK_VALUE['9'] && v <= RANK_VALUE['K'])) wetnessPoints += 0.5;

  const boardTexture: 'dry' | 'medium' | 'wet' =
    wetnessPoints >= 2.5 ? 'wet' : wetnessPoints >= 1.5 ? 'medium' : 'dry';

  return {
    hasFlushDraw,
    hasOesd,
    hasGutshot,
    hasOvercards,
    draws,
    boardTexture,
    isPairedBoard,
  };
}
