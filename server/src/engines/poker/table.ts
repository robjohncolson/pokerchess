import { v4 as uuidv4 } from 'uuid';
import {
  OPPONENT_NAMES_BY_POKER_ARCHETYPE,
  POKER_ARCHETYPE_LIST,
} from '../../../../shared/archetypes.js';
import type {
  CardCode,
  DealMode,
  LegalPokerActions,
  OpponentEngine,
  OpponentHudStats,
  PokerActionRecord,
  PokerActionType,
  PokerArchetypeId,
  PokerPhase,
  PokerPlayerPublic,
  PokerStreet,
  PokerTableState,
  PotBreakdown,
  ShowdownResult,
} from '../../../../shared/types.js';
import { decideAlgorithmicPokerAction, type HeroShoveProfile } from './bot.js';
import {
  remapCollidingCard,
  remainingDeck,
  shuffleCards,
  validateCardsForEntry,
} from './deck.js';
import { analyzeDrawsAndTexture, evaluateHand } from './evaluator.js';
import { computePotOddsPct, computeSpr } from './equity.js';
import { getDeepSeekPokerDecision, type DeepSeekPokerContext } from '../../services/deepseek.js';
import { recordPokerHandStats, recordArchetypeGuess } from '../../services/profileStore.js';

interface InternalHudCounters {
  handsPlayed: number;
  vpipActions: number;
  pfrActions: number;
  betsAndRaises: number;
  calls: number;
  facedBets: number;
  foldsToBet: number;
  showdownWins: number;
}

interface InternalPlayer {
  seatIndex: number;
  name: string;
  isHero: boolean;
  archetype: PokerArchetypeId;
  guessedArchetype?: PokerArchetypeId;
  guessCorrect?: boolean;
  stack: number;
  betThisStreet: number;
  totalContribution: number;
  folded: boolean;
  allIn: boolean;
  holeCards: CardCode[];
  lastActionLabel: string | null;
  tableTalk: string | null;
  tableTalkEngine?: OpponentEngine;
  tiltLevel: number;
  actedThisStreet: boolean;
  vpipThisHand: boolean;
  pfrThisHand: boolean;
  hud: InternalHudCounters;
}

export interface CreatePokerSessionOptions {
  dealMode?: DealMode;
  numPlayers?: number;
  engine?: OpponentEngine;
  mysteryMode?: boolean;
  archetypes?: PokerArchetypeId[];
  smallBlind?: number;
  bigBlind?: number;
  startingStack?: number;
}

function toPublicHud(h: InternalHudCounters): OpponentHudStats {
  const denom = Math.max(1, h.handsPlayed);
  return {
    handsPlayed: h.handsPlayed,
    vpipPct: Math.round((h.vpipActions / denom) * 100),
    pfrPct: Math.round((h.pfrActions / denom) * 100),
    aggressionFactor:
      h.calls === 0 ? (h.betsAndRaises > 0 ? h.betsAndRaises : 0) : Math.round((h.betsAndRaises / h.calls) * 10) / 10,
    foldToBetPct: h.facedBets === 0 ? 0 : Math.round((h.foldsToBet / h.facedBets) * 100),
    showdownWins: h.showdownWins,
  };
}

function getPositionLabel(seat: number, dealer: number, numPlayers: number): string {
  const dist = (seat - dealer + numPlayers) % numPlayers;
  if (numPlayers === 2) {
    return dist === 0 ? 'BTN/SB' : 'BB';
  }
  if (dist === 0) return 'BTN';
  if (dist === 1) return 'SB';
  if (dist === 2) return 'BB';
  if (numPlayers === 3) return 'BTN';
  if (dist === 3) return 'UTG';
  if (dist === numPlayers - 1) return 'CO';
  return 'MP';
}

function nextActiveSeat(players: InternalPlayer[], fromSeat: number): number | null {
  const n = players.length;
  for (let i = 1; i <= n; i++) {
    const idx = (fromSeat + i) % n;
    const p = players[idx];
    if (!p.folded && !p.allIn && p.stack > 0) {
      return idx;
    }
  }
  return null;
}

export class PokerTableSession {
  readonly sessionId: string;
  readonly dealMode: DealMode;
  readonly engine: OpponentEngine;
  readonly mysteryMode: boolean;
  readonly numPlayers: number;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly startingStack: number;

  private players: InternalPlayer[] = [];
  private handNumber = 0;
  private dealerSeat = 0;
  private phase: PokerPhase = 'awaiting_hero_cards';
  private street: PokerStreet | null = null;
  private pot = 0;
  private currentBet = 0;
  private minRaise = 20;
  private lastRaiseSize = 20;
  private actionSeat: number | null = null;
  private communityCards: CardCode[] = [];
  private digitalDeck: CardCode[] = [];
  private actionLog: PokerActionRecord[] = [];
  private showdown: ShowdownResult | null = null;
  private lastFallbackReason: string | null = null;
  private statusMessage: string | null = null;
  private preflopAggressorSeat: number | null = null;
  private heroStartStackThisHand = 0;
  private heroFacedBetThisHand = false;
  private heroFoldedToBetThisHand = false;
  private heroVpipThisHand = false;
  private heroPfrThisHand = false;
  private heroBetsAndRaises = 0;
  private heroCalls = 0;
  private heroAllInHandsCount = 0;
  private heroConsecutiveAllIns = 0;
  private heroAllInThisHand = false;
  private heroActedHandsCount = 0;
  private heroActedThisHand = false;
  private recentHandSummaries: string[] = [];
  private internalNotes: string[] = [];

  constructor(opts: CreatePokerSessionOptions) {
    this.sessionId = uuidv4();
    this.dealMode = opts.dealMode ?? 'physical';
    this.engine = opts.engine ?? 'algorithm';
    this.mysteryMode = opts.mysteryMode ?? false;
    this.numPlayers = Math.max(2, Math.min(6, opts.numPlayers ?? 2));
    this.smallBlind = opts.smallBlind ?? 10;
    this.bigBlind = opts.bigBlind ?? 20;
    this.startingStack = opts.startingStack ?? 1000;

    // Seat 0 is always Hero
    this.players.push({
      seatIndex: 0,
      name: 'You',
      isHero: true,
      archetype: 'nit',
      stack: this.startingStack,
      betThisStreet: 0,
      totalContribution: 0,
      folded: false,
      allIn: false,
      holeCards: [],
      lastActionLabel: null,
      tableTalk: null,
      tiltLevel: 0,
      actedThisStreet: false,
      vpipThisHand: false,
      pfrThisHand: false,
      hud: {
        handsPlayed: 0,
        vpipActions: 0,
        pfrActions: 0,
        betsAndRaises: 0,
        calls: 0,
        facedBets: 0,
        foldsToBet: 0,
        showdownWins: 0,
      },
    });

    const usedNames = new Set<string>();
    for (let s = 1; s < this.numPlayers; s++) {
      const chosenArch: PokerArchetypeId =
        opts.archetypes?.[s - 1] ??
        POKER_ARCHETYPE_LIST[
          this.mysteryMode
            ? Math.floor(Math.random() * POKER_ARCHETYPE_LIST.length)
            : (s - 1) % POKER_ARCHETYPE_LIST.length
        ];
      const namesPool = OPPONENT_NAMES_BY_POKER_ARCHETYPE[chosenArch];
      const pickedName =
        namesPool.find((n) => !usedNames.has(n)) ?? `Seat ${s + 1}`;
      usedNames.add(pickedName);

      this.players.push({
        seatIndex: s,
        name: this.mysteryMode ? `Player ${s + 1}` : pickedName,
        isHero: false,
        archetype: chosenArch,
        stack: this.startingStack,
        betThisStreet: 0,
        totalContribution: 0,
        folded: false,
        allIn: false,
        holeCards: [],
        lastActionLabel: null,
        tableTalk: null,
        tiltLevel: 10,
        actedThisStreet: false,
        vpipThisHand: false,
        pfrThisHand: false,
        hud: {
          handsPlayed: 0,
          vpipActions: 0,
          pfrActions: 0,
          betsAndRaises: 0,
          calls: 0,
          facedBets: 0,
          foldsToBet: 0,
          showdownWins: 0,
        },
      });
    }

    // Start first hand immediately (sync portion; digital mode async AI turn handled via helper)
    this.setupNewHandSync();
  }

  private getSbSeat(): number {
    return this.numPlayers === 2
      ? this.dealerSeat
      : (this.dealerSeat + 1) % this.numPlayers;
  }

  private getBbSeat(): number {
    return this.numPlayers === 2
      ? (this.dealerSeat + 1) % this.numPlayers
      : (this.dealerSeat + 2) % this.numPlayers;
  }

  private getPreflopFirstActor(): number {
    if (this.numPlayers === 2) return this.dealerSeat; // SB/BTN acts first preflop in HU
    return (this.getBbSeat() + 1) % this.numPlayers;
  }

  private getPostflopFirstActor(): number {
    if (this.numPlayers === 2) return this.getBbSeat(); // BB acts first postflop in HU
    return (this.dealerSeat + 1) % this.numPlayers;
  }

  private postBlind(seat: number, amount: number, label: string) {
    const p = this.players[seat];
    const paid = Math.min(p.stack, amount);
    p.stack -= paid;
    p.betThisStreet += paid;
    p.totalContribution += paid;
    this.pot += paid;
    if (p.stack === 0) p.allIn = true;
    p.lastActionLabel = label;
  }

  private setupNewHandSync() {
    this.handNumber++;
    if (this.handNumber > 1) {
      this.dealerSeat = (this.dealerSeat + 1) % this.numPlayers;
    }

    // Auto-rebuy busted stacks so interpersonal sessions stay flowing
    for (const p of this.players) {
      if (p.stack < this.bigBlind * 2) {
        p.stack = this.startingStack;
      }
      p.betThisStreet = 0;
      p.totalContribution = 0;
      p.folded = false;
      p.allIn = false;
      p.holeCards = [];
      p.lastActionLabel = null;
      p.tableTalk = null;
      p.actedThisStreet = false;
      p.vpipThisHand = false;
      p.pfrThisHand = false;
    }

    this.pot = 0;
    this.currentBet = this.bigBlind;
    this.lastRaiseSize = this.bigBlind;
    this.minRaise = this.bigBlind * 2;
    this.communityCards = [];
    this.actionLog = [];
    this.showdown = null;
    this.lastFallbackReason = null;
    this.preflopAggressorSeat = null;
    this.internalNotes = [];

    this.heroStartStackThisHand = this.players[0].stack;
    this.heroFacedBetThisHand = false;
    this.heroFoldedToBetThisHand = false;
    this.heroVpipThisHand = false;
    this.heroPfrThisHand = false;
    this.heroBetsAndRaises = 0;
    this.heroCalls = 0;
    this.heroAllInThisHand = false;
    this.heroActedThisHand = false;

    // Post blinds
    this.postBlind(this.getSbSeat(), this.smallBlind, `SB $${this.smallBlind}`);
    this.postBlind(this.getBbSeat(), this.bigBlind, `BB $${this.bigBlind}`);

    if (this.dealMode === 'physical') {
      this.phase = 'awaiting_hero_cards';
      this.street = null;
      this.actionSeat = null;
      this.statusMessage =
        'Deal 2 hole cards to yourself from your physical deck and enter them below.';
    } else {
      // Digital mode: deal all hole cards + prepare deck
      const deck = shuffleCards(remainingDeck(new Set()));
      for (const p of this.players) {
        p.holeCards = [deck.pop()!, deck.pop()!];
      }
      this.digitalDeck = deck;
      this.phase = 'preflop';
      this.street = 'preflop';
      this.actionSeat = this.findNextCanActFrom(this.getPreflopFirstActor(), true);
      this.statusMessage = 'Preflop action started.';
    }
  }

  private findNextCanActFrom(startSeat: number, inclusive: boolean): number | null {
    if (inclusive) {
      const p = this.players[startSeat];
      if (!p.folded && !p.allIn && p.stack > 0) return startSeat;
    }
    return nextActiveSeat(this.players, startSeat);
  }

  async startNewHand(): Promise<PokerTableState> {
    this.setupNewHandSync();
    if (this.dealMode === 'digital') {
      await this.runAiTurnsUntilWait();
    }
    return this.getPublicState();
  }

  async kickoffInitialHand(): Promise<PokerTableState> {
    if (this.dealMode === 'digital' && this.actionSeat !== null && this.actionSeat !== 0) {
      await this.runAiTurnsUntilWait();
    }
    return this.getPublicState();
  }

  getUsedPhysicalCards(): CardCode[] {
    if (this.dealMode !== 'physical') return [];
    const heroCards = this.players[0]?.holeCards ?? [];
    return [...heroCards, ...this.communityCards];
  }

  getExpectedPhysicalCardCount(): number {
    if (this.phase === 'awaiting_hero_cards') return 2;
    if (this.phase === 'awaiting_flop') return 3;
    if (this.phase === 'awaiting_turn') return 1;
    if (this.phase === 'awaiting_river') return 1;
    return 0;
  }

  async submitPhysicalCards(cards: CardCode[]): Promise<PokerTableState> {
    const expected = this.getExpectedPhysicalCardCount();
    if (expected === 0) {
      throw new Error(`Not currently waiting for physical cards (phase: ${this.phase}).`);
    }

    const usedPhysical = new Set<CardCode>(this.getUsedPhysicalCards());
    const validation = validateCardsForEntry(cards, expected, usedPhysical);
    if (!validation.ok) {
      throw new Error(validation.error);
    }

    if (this.phase === 'awaiting_hero_cards') {
      this.players[0].holeCards = [...cards];
      // Secretly deal virtual cards to AI opponents from remaining 50 cards
      const excluded = new Set<CardCode>(cards);
      const pool = shuffleCards(remainingDeck(excluded));
      for (let s = 1; s < this.players.length; s++) {
        this.players[s].holeCards = [pool.pop()!, pool.pop()!];
      }
      this.phase = 'preflop';
      this.street = 'preflop';
      this.actionSeat = this.findNextCanActFrom(this.getPreflopFirstActor(), true);
      this.statusMessage = 'Preflop action live.';
      await this.runAiTurnsUntilWait();
      return this.getPublicState();
    }

    // Board cards (Flop / Turn / River) — perform zero-info-leak collision remapping
    const newUsed = new Set<CardCode>([
      ...this.players[0].holeCards,
      ...this.communityCards,
      ...cards,
    ]);
    // Also mark all non-colliding AI virtual cards as occupied so replacements never collide with each other
    const occupiedAll = new Set<CardCode>(newUsed);
    for (let s = 1; s < this.players.length; s++) {
      for (const c of this.players[s].holeCards) {
        if (!newUsed.has(c)) {
          occupiedAll.add(c);
        }
      }
    }

    const newCardSet = new Set<CardCode>(cards);
    for (let s = 1; s < this.players.length; s++) {
      const p = this.players[s];
      p.holeCards = p.holeCards.map((c) => {
        if (newCardSet.has(c)) {
          const replacement = remapCollidingCard(c, occupiedAll);
          occupiedAll.add(replacement);
          return replacement;
        }
        return c;
      });
    }

    this.communityCards.push(...cards);
    this.resetStreetBetting();

    if (this.phase === 'awaiting_flop') {
      this.phase = 'flop';
      this.street = 'flop';
      this.statusMessage = 'Flop dealt.';
    } else if (this.phase === 'awaiting_turn') {
      this.phase = 'turn';
      this.street = 'turn';
      this.statusMessage = 'Turn dealt.';
    } else if (this.phase === 'awaiting_river') {
      this.phase = 'river';
      this.street = 'river';
      this.statusMessage = 'River dealt.';
    }

    // If everyone remaining is all-in (fewer than 2 players can act), skip directly to next physical street or showdown
    if (this.countPlayersWhoCanAct() < 2) {
      this.advanceStreetOrShowdown();
      return this.getPublicState();
    }

    this.actionSeat = this.findNextCanActFrom(this.getPostflopFirstActor(), true);
    await this.runAiTurnsUntilWait();
    return this.getPublicState();
  }

  private resetStreetBetting() {
    for (const p of this.players) {
      p.betThisStreet = 0;
      p.actedThisStreet = false;
      if (!p.folded && !p.allIn) {
        p.lastActionLabel = null;
      }
    }
    this.currentBet = 0;
    this.lastRaiseSize = this.bigBlind;
    this.minRaise = this.bigBlind;
  }

  private countNonFolded(): number {
    return this.players.filter((p) => !p.folded).length;
  }

  private countPlayersWhoCanAct(): number {
    return this.players.filter((p) => !p.folded && !p.allIn && p.stack > 0).length;
  }

  getLegalActions(seatIndex: number): LegalPokerActions {
    const p = this.players[seatIndex];
    const callAmount = Math.max(0, Math.min(p.stack, this.currentBet - p.betThisStreet));
    const canCheck = this.currentBet <= p.betThisStreet;
    const canFold = !canCheck;
    const canCall = !canCheck && p.stack > 0;
    const maxBetTo = p.betThisStreet + p.stack;
    const canBet = canCheck && p.stack > 0;
    const canRaise = !canCheck && p.stack > callAmount;
    const minRaiseTo = Math.min(
      maxBetTo,
      canCheck ? this.bigBlind : this.currentBet + this.lastRaiseSize
    );

    const oppStacks = this.players
      .filter((o) => o.seatIndex !== seatIndex && !o.folded)
      .map((o) => o.stack);
    const maxOppStack = oppStacks.length > 0 ? Math.max(...oppStacks) : p.stack;
    const effectiveStack = Math.min(p.stack, maxOppStack);

    return {
      canFold,
      canCheck,
      canCall,
      callAmount,
      canBet,
      canRaise,
      minRaiseTo,
      maxBetTo,
      potOddsPct: computePotOddsPct(callAmount, this.pot),
      spr: computeSpr(effectiveStack, this.pot),
    };
  }

  async submitHeroAction(action: PokerActionType, amount?: number): Promise<PokerTableState> {
    if (this.actionSeat !== 0) {
      throw new Error('It is not currently your turn to act.');
    }
    if (!this.street || this.phase === 'showdown') {
      throw new Error('Cannot act right now.');
    }

    const legal = this.getLegalActions(0);
    this.heroActedThisHand = true;
    if (this.street === 'preflop' && (action === 'call' || action === 'bet' || action === 'raise' || action === 'all_in')) {
      this.heroVpipThisHand = true;
    }
    if (this.street === 'preflop' && (action === 'bet' || action === 'raise' || action === 'all_in')) {
      this.heroPfrThisHand = true;
    }
    if (legal.callAmount > 0) {
      this.heroFacedBetThisHand = true;
      if (action === 'fold') this.heroFoldedToBetThisHand = true;
    }
    if (action === 'bet' || action === 'raise' || action === 'all_in') {
      this.heroBetsAndRaises++;
    } else if (action === 'call') {
      this.heroCalls++;
    }

    this.applyAction(0, action, amount, undefined, 'hero');
    await this.afterActionApplied();
    return this.getPublicState();
  }

  private applyAction(
    seatIndex: number,
    action: PokerActionType,
    raiseToAmount: number | undefined,
    tableTalk: string | undefined,
    source: 'hero' | 'algorithm' | 'deepseek',
    internalRead?: string
  ) {
    const p = this.players[seatIndex];
    const legal = this.getLegalActions(seatIndex);
    let resolvedAction: PokerActionType = action;
    let deltaChips = 0;

    if (resolvedAction === 'fold') {
      if (legal.canCheck) {
        resolvedAction = 'check';
      } else {
        p.folded = true;
        p.lastActionLabel = 'Fold';
        if (legal.callAmount > 0) {
          p.hud.facedBets++;
          p.hud.foldsToBet++;
        }
      }
    }

    if (resolvedAction === 'check') {
      if (!legal.canCheck) {
        resolvedAction = 'call';
      } else {
        p.lastActionLabel = 'Check';
      }
    }

    if (resolvedAction === 'call') {
      deltaChips = legal.callAmount;
      p.stack -= deltaChips;
      p.betThisStreet += deltaChips;
      p.totalContribution += deltaChips;
      this.pot += deltaChips;
      if (p.stack === 0) p.allIn = true;
      p.lastActionLabel = p.allIn ? `Call All-In $${p.betThisStreet}` : `Call $${deltaChips}`;
      p.hud.calls++;
      if (legal.callAmount > 0) p.hud.facedBets++;
      if (this.street === 'preflop') p.vpipThisHand = true;
    }

    if (resolvedAction === 'bet' || resolvedAction === 'raise' || resolvedAction === 'all_in') {
      let target = raiseToAmount ?? (resolvedAction === 'all_in' ? legal.maxBetTo : legal.minRaiseTo);
      if (resolvedAction === 'all_in') target = legal.maxBetTo;
      target = Math.max(legal.minRaiseTo, Math.min(legal.maxBetTo, Math.round(target)));
      deltaChips = Math.max(0, target - p.betThisStreet);
      if (deltaChips > p.stack) deltaChips = p.stack;
      const newTotalBet = p.betThisStreet + deltaChips;

      if (newTotalBet <= this.currentBet && p.stack > 0) {
        // Treat as call if target didn't actually beat currentBet
        resolvedAction = 'call';
      } else {
        const raiseInc = newTotalBet - this.currentBet;
        if (raiseInc >= this.lastRaiseSize) {
          this.lastRaiseSize = raiseInc;
          // Re-open action for other non-folded, non-all-in players
          for (const other of this.players) {
            if (other.seatIndex !== seatIndex && !other.folded && !other.allIn) {
              other.actedThisStreet = false;
            }
          }
        }
        this.currentBet = Math.max(this.currentBet, newTotalBet);
        this.minRaise = this.currentBet + this.lastRaiseSize;
        if (this.street === 'preflop') {
          p.vpipThisHand = true;
          p.pfrThisHand = true;
          this.preflopAggressorSeat = seatIndex;
        }
        p.hud.betsAndRaises++;
        if (legal.callAmount > 0) p.hud.facedBets++;
      }

      p.stack -= deltaChips;
      p.betThisStreet = newTotalBet;
      p.totalContribution += deltaChips;
      this.pot += deltaChips;
      if (p.stack === 0) {
        p.allIn = true;
        resolvedAction = 'all_in';
        p.lastActionLabel = `All-In $${newTotalBet}`;
      } else {
        p.lastActionLabel = `${resolvedAction === 'bet' ? 'Bet' : 'Raise'} $${newTotalBet}`;
      }
    }

    p.actedThisStreet = true;
    if (tableTalk) {
      p.tableTalk = tableTalk;
      p.tableTalkEngine = source === 'deepseek' ? 'deepseek' : 'algorithm';
    }

    this.actionLog.push({
      street: this.street!,
      seatIndex,
      actorName: p.name,
      action: resolvedAction,
      amount: deltaChips,
      potAfter: this.pot,
      tableTalk,
      source,
    });

    if (internalRead && !p.isHero) {
      this.internalNotes.push(`[${this.street} ${p.name}] ${internalRead}`);
    }

    if (
      seatIndex === 0 &&
      (resolvedAction === 'all_in' ||
        ((resolvedAction === 'bet' || resolvedAction === 'raise') &&
          deltaChips >= this.bigBlind * 15 &&
          deltaChips >= Math.max(this.pot * 2, this.bigBlind * 15)))
    ) {
      this.heroAllInThisHand = true;
    }

    // Tilt bump when Hero raises or repeatedly shoves all-in
    if (
      source === 'hero' &&
      (resolvedAction === 'raise' || resolvedAction === 'all_in' || resolvedAction === 'bet')
    ) {
      for (const other of this.players) {
        if (!other.isHero && !other.folded) {
          if (this.heroAllInThisHand && this.heroConsecutiveAllIns >= 1) {
            other.tiltLevel = Math.min(
              100,
              other.tiltLevel + (other.archetype === 'tilter' ? 12 : 6)
            );
          } else if (other.archetype === 'tilter') {
            other.tiltLevel = Math.min(100, other.tiltLevel + 7);
          }
        }
      }
    }
  }

  private getHeroShoveProfile(): HeroShoveProfile {
    const completedActedHands = this.heroActedHandsCount;
    const handsObserved = completedActedHands + (this.heroAllInThisHand ? 1 : 0);
    const allInHands = this.heroAllInHandsCount + (this.heroAllInThisHand ? 1 : 0);
    const consecutiveAllIns = this.heroAllInThisHand
      ? this.heroConsecutiveAllIns + 1
      : this.heroConsecutiveAllIns;
    const allInPct = handsObserved > 0 ? Math.round((allInHands / handsObserved) * 100) : 0;
    const suspicionLevel: HeroShoveProfile['suspicionLevel'] =
      consecutiveAllIns >= 3 || (handsObserved >= 3 && allInPct >= 55)
        ? 'maniac'
        : consecutiveAllIns >= 2 || (handsObserved >= 2 && allInPct >= 35)
        ? 'elevated'
        : 'none';
    const isShoveSpamming = suspicionLevel !== 'none';
    return {
      handsObserved,
      allInHands,
      allInPct,
      consecutiveAllIns,
      isShoveSpamming,
      suspicionLevel,
    };
  }

  private isBettingRoundComplete(): boolean {
    const active = this.players.filter((p) => !p.folded && !p.allIn && p.stack > 0);
    if (active.length === 0) return true;
    if (this.countNonFolded() <= 1) return true;
    return active.every((p) => p.actedThisStreet && p.betThisStreet === this.currentBet);
  }

  private async afterActionApplied() {
    if (this.countNonFolded() <= 1) {
      this.finishHandByFold();
      return;
    }

    if (this.isBettingRoundComplete()) {
      this.advanceStreetOrShowdown();
      if (this.phase === 'flop' || this.phase === 'turn' || this.phase === 'river') {
        await this.runAiTurnsUntilWait();
      }
      return;
    }

    this.actionSeat = nextActiveSeat(this.players, this.actionSeat ?? 0);
    await this.runAiTurnsUntilWait();
  }

  private advanceStreetOrShowdown() {
    if (this.countNonFolded() <= 1) {
      this.finishHandByFold();
      return;
    }

    if (this.street === 'river') {
      this.resolveShowdown();
      return;
    }

    if (this.dealMode === 'physical') {
      if (this.street === 'preflop') {
        this.phase = 'awaiting_flop';
        this.actionSeat = null;
        this.statusMessage =
          'Deal 3 Flop cards from your physical deck and enter them below.';
      } else if (this.street === 'flop') {
        this.phase = 'awaiting_turn';
        this.actionSeat = null;
        this.statusMessage =
          'Deal 1 Turn card from your physical deck and enter it below.';
      } else if (this.street === 'turn') {
        this.phase = 'awaiting_river';
        this.actionSeat = null;
        this.statusMessage =
          'Deal 1 River card from your physical deck and enter it below.';
      }
      return;
    }

    // Digital mode: deal community cards automatically
    this.resetStreetBetting();
    if (this.street === 'preflop') {
      this.communityCards.push(this.digitalDeck.pop()!, this.digitalDeck.pop()!, this.digitalDeck.pop()!);
      this.street = 'flop';
      this.phase = 'flop';
    } else if (this.street === 'flop') {
      this.communityCards.push(this.digitalDeck.pop()!);
      this.street = 'turn';
      this.phase = 'turn';
    } else if (this.street === 'turn') {
      this.communityCards.push(this.digitalDeck.pop()!);
      this.street = 'river';
      this.phase = 'river';
    }

    if (this.countPlayersWhoCanAct() < 2) {
      this.advanceStreetOrShowdown();
      return;
    }

    this.actionSeat = this.findNextCanActFrom(this.getPostflopFirstActor(), true);
  }

  private async runAiTurnsUntilWait() {
    let guard = 0;
    while (
      guard++ < 30 &&
      this.actionSeat !== null &&
      this.actionSeat !== 0 &&
      this.street !== null &&
      this.phase !== 'showdown' &&
      !this.phase.startsWith('awaiting_')
    ) {
      const seat = this.actionSeat;
      const p = this.players[seat];
      if (p.folded || p.allIn || p.stack <= 0) {
        this.actionSeat = nextActiveSeat(this.players, seat);
        continue;
      }

      const legal = this.getLegalActions(seat);
      const numActiveOpponents = this.players.filter((o) => o.seatIndex !== seat && !o.folded).length;
      const inPosition = seat === this.dealerSeat;
      const heroShoveProfile = this.getHeroShoveProfile();
      const allInOpponents = Math.max(
        1,
        this.players.filter(
          (o) =>
            o.seatIndex !== seat &&
            !o.folded &&
            (o.allIn || o.betThisStreet >= this.currentBet)
        ).length
      );
      const playersBehind = this.players.filter(
        (o) =>
          o.seatIndex !== seat &&
          !o.folded &&
          !o.allIn &&
          o.stack > 0 &&
          (!o.actedThisStreet || o.betThisStreet < this.currentBet)
      ).length;
      const facingAllIn =
        legal.callAmount > 0 &&
        (legal.callAmount >= p.stack * 0.65 ||
          this.players.some(
            (o) =>
              o.seatIndex !== seat &&
              !o.folded &&
              o.allIn &&
              o.betThisStreet >= this.currentBet
          ));

      const baseline = decideAlgorithmicPokerAction({
        archetype: p.archetype,
        tiltLevel: p.tiltLevel,
        holeCards: p.holeCards,
        board: this.communityCards,
        street: this.street,
        pot: this.pot,
        currentBet: this.currentBet,
        betThisStreet: p.betThisStreet,
        stack: p.stack,
        bigBlind: this.bigBlind,
        numActiveOpponents,
        inPosition,
        facingRaise: this.currentBet > this.bigBlind,
        isPreflopAggressor: this.preflopAggressorSeat === seat,
        legal,
        heroHud: toPublicHud(this.players[0].hud),
        facingAllIn,
        heroShoveProfile,
        allInOpponents,
        playersBehind,
      });

      let chosenAction = baseline.action;
      let chosenRaiseTo = baseline.raiseTo;
      let chosenTalk = baseline.tableTalk;
      let chosenRead = baseline.internalRead;
      let usedSource: 'algorithm' | 'deepseek' = 'algorithm';

      if (this.engine === 'deepseek') {
        const dsCtx: DeepSeekPokerContext = {
          opponentName: p.name,
          archetype: p.archetype,
          tiltLevel: p.tiltLevel,
          holeCards: p.holeCards,
          board: this.communityCards,
          street: this.street,
          pot: this.pot,
          stack: p.stack,
          positionLabel: getPositionLabel(seat, this.dealerSeat, this.numPlayers),
          legal,
          heroHud: toPublicHud(this.players[0].hud),
          recentActions: this.actionLog.slice(-6).map((a) => `${a.street}:${a.actorName} ${a.action} ${a.amount}`),
          facingAllIn,
          heroShoveProfile,
          recentHandSummaries: this.recentHandSummaries.slice(-5),
          mathAnchor: {
            handName: baseline.handName,
            equityPct: Math.round(baseline.equity * 100),
            draws: baseline.draws,
            boardTexture: baseline.boardTexture,
            baselineAction: baseline.action,
            baselineRaiseTo: baseline.raiseTo,
          },
        };
        const dsRes = await getDeepSeekPokerDecision(dsCtx);
        if (dsRes.ok) {
          chosenAction = dsRes.action;
          chosenRaiseTo = dsRes.raiseTo;
          chosenTalk = dsRes.tableTalk;
          chosenRead = dsRes.internalRead;
          usedSource = 'deepseek';
          this.lastFallbackReason = null;
        } else {
          this.lastFallbackReason = dsRes.fallbackReason;
        }
      }

      this.applyAction(seat, chosenAction, chosenRaiseTo, chosenTalk, usedSource, chosenRead);

      if (this.countNonFolded() <= 1) {
        this.finishHandByFold();
        return;
      }

      if (this.isBettingRoundComplete()) {
        this.advanceStreetOrShowdown();
        const nextPhase = this.phase as PokerPhase;
        if (nextPhase.startsWith('awaiting_') || nextPhase === 'showdown') {
          return;
        }
      } else {
        this.actionSeat = nextActiveSeat(this.players, seat);
      }
    }
  }

  private buildSidePots(): { amount: number; eligibleSeats: number[] }[] {
    const contributions = this.players.map((p) => ({
      seatIndex: p.seatIndex,
      amount: p.totalContribution,
      folded: p.folded,
    }));

    const levels = [...new Set(contributions.map((c) => c.amount).filter((a) => a > 0))].sort(
      (a, b) => a - b
    );
    const pots: { amount: number; eligibleSeats: number[] }[] = [];
    let prevLevel = 0;

    for (const level of levels) {
      const slice = level - prevLevel;
      let potAmount = 0;
      const eligibleSeats: number[] = [];
      for (const c of contributions) {
        if (c.amount >= level) {
          potAmount += slice;
          if (!c.folded) eligibleSeats.push(c.seatIndex);
        } else if (c.amount > prevLevel) {
          potAmount += c.amount - prevLevel;
        }
      }
      if (potAmount > 0 && eligibleSeats.length > 0) {
        pots.push({ amount: potAmount, eligibleSeats });
      }
      prevLevel = level;
    }

    return pots;
  }

  private commitHudAndProfile(heroWon: boolean) {
    for (const p of this.players) {
      p.hud.handsPlayed++;
      if (p.vpipThisHand) p.hud.vpipActions++;
      if (p.pfrThisHand) p.hud.pfrActions++;
      // Update tilter emotional state based on hand outcome
      if (!p.isHero && p.archetype === 'tilter') {
        if (p.totalContribution >= this.bigBlind * 4 && p.folded) {
          p.tiltLevel = Math.min(100, p.tiltLevel + 18);
        } else {
          p.tiltLevel = Math.max(5, p.tiltLevel - 6);
        }
      }
    }

    if (this.heroActedThisHand) {
      this.heroActedHandsCount++;
      if (this.heroAllInThisHand) {
        this.heroAllInHandsCount++;
        this.heroConsecutiveAllIns++;
      } else {
        this.heroConsecutiveAllIns = 0;
      }
    }
    this.recentHandSummaries.push(
      `Hand #${this.handNumber}: Hero ${
        this.heroAllInThisHand ? 'shoved ALL-IN' : this.heroPfrThisHand ? 'raised' : 'played'
      }, ${heroWon ? 'Hero won' : 'AI won'} (${this.showdown?.winners[0]?.handName ?? 'done'}).`
    );
    if (this.recentHandSummaries.length > 6) {
      this.recentHandSummaries = this.recentHandSummaries.slice(-6);
    }

    const netHero = this.players[0].stack - this.heroStartStackThisHand;
    recordPokerHandStats({
      engine: this.engine,
      won: heroWon,
      netChips: netHero,
      vpip: this.heroVpipThisHand,
      pfr: this.heroPfrThisHand,
      betsAndRaises: this.heroBetsAndRaises,
      calls: this.heroCalls,
      facedBet: this.heroFacedBetThisHand,
      foldedToBet: this.heroFoldedToBetThisHand,
    });
  }

  private finishHandByFold() {
    const winner = this.players.find((p) => !p.folded)!;
    const totalWon = this.pot;
    winner.stack += totalWon;
    this.pot = 0;

    const revealedArchetypes: Record<number, PokerArchetypeId> = {};
    const revealedTilt: Record<number, number> = {};
    for (const p of this.players) {
      if (!p.isHero) {
        revealedArchetypes[p.seatIndex] = p.archetype;
        revealedTilt[p.seatIndex] = p.tiltLevel;
      }
    }

    const netHero = this.players[0].stack - this.heroStartStackThisHand;
    this.showdown = {
      winners: [
        {
          seatIndex: winner.seatIndex,
          name: winner.name,
          amountWon: totalWon,
          handName: 'Uncontested',
          description: 'Everyone else folded',
          bestFive: winner.holeCards,
        },
      ],
      pots: [{ amount: totalWon, eligibleSeats: [winner.seatIndex], winnerSeats: [winner.seatIndex], winningHandName: 'Uncontested' }],
      netHeroChange: netHero,
      revealedArchetypes,
      revealedTilt,
    };

    this.phase = 'showdown';
    this.actionSeat = null;
    this.statusMessage = `${winner.name} wins $${totalWon} (uncontested).`;
    this.commitHudAndProfile(winner.seatIndex === 0);
  }

  private resolveShowdown() {
    const sidePots = this.buildSidePots();
    const evaluations = new Map<number, ReturnType<typeof evaluateHand>>();
    for (const p of this.players) {
      if (!p.folded) {
        evaluations.set(p.seatIndex, evaluateHand([...p.holeCards, ...this.communityCards]));
      }
    }

    const winningsBySeat = new Map<number, number>();
    const potBreakdowns: PotBreakdown[] = [];

    for (const sp of sidePots) {
      let bestScore = -1;
      let winnerSeats: number[] = [];
      for (const seat of sp.eligibleSeats) {
        const score = evaluations.get(seat)!.score;
        if (score > bestScore) {
          bestScore = score;
          winnerSeats = [seat];
        } else if (score === bestScore) {
          winnerSeats.push(seat);
        }
      }

      const share = Math.floor(sp.amount / winnerSeats.length);
      let remainder = sp.amount - share * winnerSeats.length;
      for (const seat of winnerSeats) {
        const extra = remainder > 0 ? 1 : 0;
        remainder = Math.max(0, remainder - 1);
        winningsBySeat.set(seat, (winningsBySeat.get(seat) ?? 0) + share + extra);
      }

      potBreakdowns.push({
        amount: sp.amount,
        eligibleSeats: sp.eligibleSeats,
        winnerSeats,
        winningHandName: evaluations.get(winnerSeats[0])?.description,
      });
    }

    const winnersSummary: ShowdownResult['winners'] = [];
    for (const [seat, amount] of winningsBySeat.entries()) {
      const p = this.players[seat];
      p.stack += amount;
      p.hud.showdownWins++;
      const ev = evaluations.get(seat)!;
      winnersSummary.push({
        seatIndex: seat,
        name: p.name,
        amountWon: amount,
        handName: ev.categoryName,
        description: ev.description,
        bestFive: ev.bestFive,
      });

      if (!p.isHero && p.archetype === 'tilter') {
        p.tiltLevel = Math.max(5, p.tiltLevel - 15);
      }
    }

    // Tilter gets tilted after losing at showdown
    for (const p of this.players) {
      if (!p.isHero && p.archetype === 'tilter' && !p.folded && !winningsBySeat.has(p.seatIndex)) {
        p.tiltLevel = Math.min(100, p.tiltLevel + 28);
      }
    }

    this.pot = 0;
    const revealedArchetypes: Record<number, PokerArchetypeId> = {};
    const revealedTilt: Record<number, number> = {};
    for (const p of this.players) {
      if (!p.isHero) {
        revealedArchetypes[p.seatIndex] = p.archetype;
        revealedTilt[p.seatIndex] = p.tiltLevel;
      }
    }

    const heroEval = evaluations.get(0);
    const netHero = this.players[0].stack - this.heroStartStackThisHand;
    this.showdown = {
      winners: winnersSummary,
      pots: potBreakdowns,
      netHeroChange: netHero,
      revealedArchetypes,
      revealedTilt,
      heroHandName: heroEval?.description,
    };

    this.phase = 'showdown';
    this.actionSeat = null;
    this.statusMessage = winnersSummary
      .map((w) => `${w.name} wins $${w.amountWon} with ${w.description}`)
      .join(' | ');
    this.commitHudAndProfile((winningsBySeat.get(0) ?? 0) > 0);
  }

  guessArchetype(seatIndex: number, guess: PokerArchetypeId): { correct: boolean; actual: PokerArchetypeId } {
    const p = this.players[seatIndex];
    if (!p || p.isHero) {
      throw new Error('Invalid opponent seat.');
    }
    const correct = p.archetype === guess;
    p.guessedArchetype = guess;
    p.guessCorrect = correct;
    recordArchetypeGuess(correct);
    return { correct, actual: p.archetype };
  }

  getDebriefContext() {
    const hero = this.players[0];
    const opponents = this.players.slice(1).map((p) => ({
      name: p.name,
      archetype: p.archetype,
      tiltLevel: p.tiltLevel,
      holeCards: p.holeCards,
      hud: toPublicHud(p.hud),
    }));
    return {
      dealMode: this.dealMode,
      heroHoleCards: hero.holeCards,
      communityCards: this.communityCards,
      actionLog: this.actionLog,
      showdown: this.showdown,
      opponents,
      heroHud: toPublicHud(hero.hud),
      internalNotes: this.internalNotes,
    };
  }

  getPublicState(): PokerTableState {
    const isShowdown = this.phase === 'showdown';
    const sbSeat = this.getSbSeat();
    const bbSeat = this.getBbSeat();

    const playersPublic: PokerPlayerPublic[] = this.players.map((p) => {
      const revealArch = !this.mysteryMode || isShowdown || p.guessCorrect !== undefined;
      const showCards = p.isHero || (isShowdown && !p.folded && this.countNonFolded() > 1);
      return {
        seatIndex: p.seatIndex,
        name: p.name,
        isHero: p.isHero,
        archetype: p.isHero ? null : revealArch ? p.archetype : null,
        mysteryHidden: !p.isHero && !revealArch,
        guessedArchetype: p.guessedArchetype,
        guessCorrect: p.guessCorrect,
        stack: p.stack,
        betThisStreet: p.betThisStreet,
        totalContribution: p.totalContribution,
        folded: p.folded,
        allIn: p.allIn,
        isDealer: p.seatIndex === this.dealerSeat,
        isSmallBlind: p.seatIndex === sbSeat,
        isBigBlind: p.seatIndex === bbSeat,
        positionLabel: getPositionLabel(p.seatIndex, this.dealerSeat, this.numPlayers),
        holeCards: showCards && p.holeCards.length > 0 ? [...p.holeCards] : null,
        lastActionLabel: p.lastActionLabel,
        tableTalk: p.tableTalk,
        tableTalkEngine: p.tableTalkEngine,
        tiltLevel: !p.isHero && isShowdown ? p.tiltLevel : null,
        hud: toPublicHud(p.hud),
      };
    });

    let heroEquityHint: PokerTableState['heroEquityHint'] = null;
    if (this.players[0].holeCards.length === 2) {
      const ev = evaluateHand([...this.players[0].holeCards, ...this.communityCards]);
      const dr = analyzeDrawsAndTexture(this.players[0].holeCards, this.communityCards);
      heroEquityHint = {
        handName: ev.description,
        draws: dr.draws,
        boardTexture: dr.boardTexture,
      };
    }

    return {
      sessionId: this.sessionId,
      dealMode: this.dealMode,
      engine: this.engine,
      mysteryMode: this.mysteryMode,
      numPlayers: this.numPlayers,
      handNumber: this.handNumber,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      startingStack: this.startingStack,
      phase: this.phase,
      street: this.street,
      pot: this.pot,
      currentBet: this.currentBet,
      minRaise: this.minRaise,
      dealerSeat: this.dealerSeat,
      actionSeat: this.actionSeat,
      communityCards: [...this.communityCards],
      usedPhysicalCards: this.getUsedPhysicalCards(),
      expectedPhysicalCardCount: this.getExpectedPhysicalCardCount(),
      players: playersPublic,
      actionLog: [...this.actionLog],
      legalActions: this.actionSeat === 0 ? this.getLegalActions(0) : null,
      showdown: this.showdown,
      lastFallbackReason: this.lastFallbackReason,
      statusMessage: this.statusMessage,
      heroEquityHint,
    };
  }

  serialize(): PokerSessionSnapshot {
    return {
      sessionId: this.sessionId,
      dealMode: this.dealMode,
      engine: this.engine,
      mysteryMode: this.mysteryMode,
      numPlayers: this.numPlayers,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      startingStack: this.startingStack,
      players: this.players.map((p) => ({
        ...p,
        holeCards: [...p.holeCards],
        hud: { ...p.hud },
      })),
      handNumber: this.handNumber,
      dealerSeat: this.dealerSeat,
      phase: this.phase,
      street: this.street,
      pot: this.pot,
      currentBet: this.currentBet,
      minRaise: this.minRaise,
      lastRaiseSize: this.lastRaiseSize,
      actionSeat: this.actionSeat,
      communityCards: [...this.communityCards],
      digitalDeck: [...this.digitalDeck],
      actionLog: [...this.actionLog],
      showdown: this.showdown,
      lastFallbackReason: this.lastFallbackReason,
      statusMessage: this.statusMessage,
      preflopAggressorSeat: this.preflopAggressorSeat,
      heroStartStackThisHand: this.heroStartStackThisHand,
      heroFacedBetThisHand: this.heroFacedBetThisHand,
      heroFoldedToBetThisHand: this.heroFoldedToBetThisHand,
      heroVpipThisHand: this.heroVpipThisHand,
      heroPfrThisHand: this.heroPfrThisHand,
      heroBetsAndRaises: this.heroBetsAndRaises,
      heroCalls: this.heroCalls,
      heroAllInHandsCount: this.heroAllInHandsCount,
      heroConsecutiveAllIns: this.heroConsecutiveAllIns,
      heroAllInThisHand: this.heroAllInThisHand,
      heroActedHandsCount: this.heroActedHandsCount,
      heroActedThisHand: this.heroActedThisHand,
      recentHandSummaries: [...this.recentHandSummaries],
      internalNotes: [...this.internalNotes],
    };
  }

  static deserialize(snapshot: PokerSessionSnapshot): PokerTableSession {
    const instance = Object.create(PokerTableSession.prototype) as PokerTableSession;
    Object.assign(instance, {
      sessionId: snapshot.sessionId,
      dealMode: snapshot.dealMode,
      engine: snapshot.engine,
      mysteryMode: snapshot.mysteryMode,
      numPlayers: snapshot.numPlayers,
      smallBlind: snapshot.smallBlind,
      bigBlind: snapshot.bigBlind,
      startingStack: snapshot.startingStack,
      players: snapshot.players.map((p) => ({
        ...p,
        holeCards: [...p.holeCards],
        hud: { ...p.hud },
      })),
      handNumber: snapshot.handNumber,
      dealerSeat: snapshot.dealerSeat,
      phase: snapshot.phase,
      street: snapshot.street,
      pot: snapshot.pot,
      currentBet: snapshot.currentBet,
      minRaise: snapshot.minRaise,
      lastRaiseSize: snapshot.lastRaiseSize,
      actionSeat: snapshot.actionSeat,
      communityCards: [...snapshot.communityCards],
      digitalDeck: [...snapshot.digitalDeck],
      actionLog: [...snapshot.actionLog],
      showdown: snapshot.showdown,
      lastFallbackReason: snapshot.lastFallbackReason,
      statusMessage: snapshot.statusMessage,
      preflopAggressorSeat: snapshot.preflopAggressorSeat,
      heroStartStackThisHand: snapshot.heroStartStackThisHand,
      heroFacedBetThisHand: snapshot.heroFacedBetThisHand,
      heroFoldedToBetThisHand: snapshot.heroFoldedToBetThisHand,
      heroVpipThisHand: snapshot.heroVpipThisHand,
      heroPfrThisHand: snapshot.heroPfrThisHand,
      heroBetsAndRaises: snapshot.heroBetsAndRaises,
      heroCalls: snapshot.heroCalls,
      heroAllInHandsCount: snapshot.heroAllInHandsCount ?? 0,
      heroConsecutiveAllIns: snapshot.heroConsecutiveAllIns ?? 0,
      heroAllInThisHand: snapshot.heroAllInThisHand ?? false,
      heroActedHandsCount:
        snapshot.heroActedHandsCount ?? snapshot.players[0]?.hud.handsPlayed ?? 0,
      heroActedThisHand: snapshot.heroActedThisHand ?? false,
      recentHandSummaries: [...(snapshot.recentHandSummaries ?? [])],
      internalNotes: [...snapshot.internalNotes],
    });
    return instance;
  }
}

export interface PokerSessionSnapshot {
  sessionId: string;
  dealMode: DealMode;
  engine: OpponentEngine;
  mysteryMode: boolean;
  numPlayers: number;
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  players: InternalPlayer[];
  handNumber: number;
  dealerSeat: number;
  phase: PokerPhase;
  street: PokerStreet | null;
  pot: number;
  currentBet: number;
  minRaise: number;
  lastRaiseSize: number;
  actionSeat: number | null;
  communityCards: CardCode[];
  digitalDeck: CardCode[];
  actionLog: PokerActionRecord[];
  showdown: ShowdownResult | null;
  lastFallbackReason: string | null;
  statusMessage: string | null;
  preflopAggressorSeat: number | null;
  heroStartStackThisHand: number;
  heroFacedBetThisHand: boolean;
  heroFoldedToBetThisHand: boolean;
  heroVpipThisHand: boolean;
  heroPfrThisHand: boolean;
  heroBetsAndRaises: number;
  heroCalls: number;
  heroAllInHandsCount?: number;
  heroConsecutiveAllIns?: number;
  heroAllInThisHand?: boolean;
  heroActedHandsCount?: number;
  heroActedThisHand?: boolean;
  recentHandSummaries?: string[];
  internalNotes: string[];
}

// Helper for direct unit testing of internal AI cards collision check
export function __testHelperInspectAiCards(session: PokerTableSession): CardCode[][] {
  return (session as unknown as { players: InternalPlayer[] }).players
    .slice(1)
    .map((p) => [...p.holeCards]);
}
