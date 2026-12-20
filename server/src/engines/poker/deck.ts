import type { CardCode, Rank, Suit } from '../../../../shared/types.js';

export const RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
export const SUITS: Suit[] = ['s', 'h', 'd', 'c'];

export const RANK_VALUE: Record<Rank, number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

export const FULL_DECK: CardCode[] = SUITS.flatMap((suit) =>
  RANKS.map((rank) => `${rank}${suit}` as CardCode)
);

const VALID_CARD_SET = new Set<string>(FULL_DECK);

export function cardRank(card: CardCode): Rank {
  return card[0] as Rank;
}

export function cardSuit(card: CardCode): Suit {
  return card[1] as Suit;
}

export function cardRankValue(card: CardCode): number {
  return RANK_VALUE[cardRank(card)];
}

export function isValidCard(code: string): code is CardCode {
  return VALID_CARD_SET.has(code);
}

/**
 * Parses flexible card text input like "As Kh", "AhKd", "10s Jc", "as,kh"
 */
export function parseCardInput(input: string): { cards: CardCode[]; error?: string } {
  const cleaned = input.trim().replace(/[,;/|]+/g, ' ').replace(/10/g, 'T');
  if (!cleaned) {
    return { cards: [], error: 'Enter cards such as "As Kh" or "Qd 9s 4c".' };
  }

  const tokens = cleaned.includes(' ')
    ? cleaned.split(/\s+/).filter(Boolean)
    : cleaned.match(/.{1,2}/g) ?? [];

  const cards: CardCode[] = [];
  for (const raw of tokens) {
    if (raw.length !== 2) {
      return { cards: [], error: `Invalid card token "${raw}". Use rank+suit like As, Kh, Td, 7c.` };
    }
    const r = raw[0].toUpperCase();
    const s = raw[1].toLowerCase();
    const code = `${r}${s}`;
    if (!isValidCard(code)) {
      return { cards: [], error: `Unknown card "${raw}". Ranks: 2-9, T/10, J, Q, K, A. Suits: s, h, d, c.` };
    }
    cards.push(code);
  }

  return { cards };
}

export function validateCardsForEntry(
  cards: CardCode[],
  expectedCount: number,
  alreadyUsed: Set<CardCode>
): { ok: true } | { ok: false; error: string } {
  if (cards.length !== expectedCount) {
    return {
      ok: false,
      error: `Expected ${expectedCount} card${expectedCount === 1 ? '' : 's'}, received ${cards.length}.`,
    };
  }

  const seenInBatch = new Set<CardCode>();
  for (const card of cards) {
    if (!isValidCard(card)) {
      return { ok: false, error: `Invalid card: ${card}` };
    }
    if (seenInBatch.has(card)) {
      return { ok: false, error: `Duplicate card in entry: ${card}` };
    }
    if (alreadyUsed.has(card)) {
      return { ok: false, error: `Card ${card} has already been dealt physically in this hand.` };
    }
    seenInBatch.add(card);
  }

  return { ok: true };
}

export function shuffleCards<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function remainingDeck(excluded: Set<CardCode>): CardCode[] {
  return FULL_DECK.filter((c) => !excluded.has(c));
}

/**
 * Zero-info-leak collision resolver for Physical Deck Mode.
 * When Hero deals a real community card that happens to match a hidden virtual AI hole card,
 * silently swap that AI card for an unused card of the same rank (preferred) or closest rank
 * so prior betting lines stay plausible and no hidden information leaks.
 */
export function remapCollidingCard(collidingCard: CardCode, usedCards: Set<CardCode>): CardCode {
  const candidates = remainingDeck(usedCards);
  if (candidates.length === 0) {
    throw new Error('No remaining cards available to resolve physical deck collision.');
  }

  const targetVal = cardRankValue(collidingCard);
  const sameRank = candidates.filter((c) => cardRankValue(c) === targetVal);
  if (sameRank.length > 0) {
    return sameRank[Math.floor(Math.random() * sameRank.length)];
  }

  let bestDist = Infinity;
  let closest: CardCode[] = [];
  for (const c of candidates) {
    const dist = Math.abs(cardRankValue(c) - targetVal);
    if (dist < bestDist) {
      bestDist = dist;
      closest = [c];
    } else if (dist === bestDist) {
      closest.push(c);
    }
  }
  return closest[Math.floor(Math.random() * closest.length)];
}

export function formatCardPretty(card: CardCode): string {
  const suitSymbols: Record<Suit, string> = {
    s: '♠',
    h: '♥',
    d: '♦',
    c: '♣',
  };
  return `${cardRank(card)}${suitSymbols[cardSuit(card)]}`;
}
