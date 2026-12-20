import type {
  CardCode,
  LegalPokerActions,
  LiveChatMessage,
  LivePokerRoomPublic,
  LivePokerSeatPublic,
  PokerActionRecord,
  PokerActionType,
  PokerStreet,
  PotBreakdown,
  ShowdownResult,
} from '../../../../shared/types.js';
import { remainingDeck, shuffleCards } from './deck.js';
import { evaluateHand } from './evaluator.js';
import { computePotOddsPct, computeSpr } from './equity.js';

export interface LivePokerSeatInternal {
  seatIndex: number;
  playerId: string;
  displayName: string;
  stack: number;
  betThisStreet: number;
  totalContribution: number;
  folded: boolean;
  allIn: boolean;
  holeCards: CardCode[];
  lastActionLabel: string | null;
  actedThisStreet: boolean;
}

export interface LivePokerRoomState {
  roomId: string;
  version: number;
  hostId: string;
  hostName: string;
  passcode?: string;
  maxPlayers: number;
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  status: 'waiting' | 'playing';
  handNumber: number;
  phase: 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
  pot: number;
  currentBet: number;
  minRaise: number;
  lastRaiseSize: number;
  dealerSeat: number;
  actionSeat: number | null;
  communityCards: CardCode[];
  deck: CardCode[];
  seats: LivePokerSeatInternal[];
  actionLog: PokerActionRecord[];
  showdown: ShowdownResult | null;
  chat: LiveChatMessage[];
  statusMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

function getPositionLabel(seat: number, dealer: number, count: number): string {
  if (count <= 1) return 'HOST';
  const dist = (seat - dealer + count) % count;
  if (count === 2) return dist === 0 ? 'BTN/SB' : 'BB';
  if (dist === 0) return 'BTN';
  if (dist === 1) return 'SB';
  if (dist === 2) return 'BB';
  if (count === 3) return 'BTN';
  if (dist === 3) return 'UTG';
  if (dist === count - 1) return 'CO';
  return 'MP';
}

function getSbSeat(room: LivePokerRoomState): number {
  const n = room.seats.length;
  return n === 2 ? room.dealerSeat % n : (room.dealerSeat + 1) % n;
}

function getBbSeat(room: LivePokerRoomState): number {
  const n = room.seats.length;
  return n === 2 ? (room.dealerSeat + 1) % n : (room.dealerSeat + 2) % n;
}

function nextActiveSeat(seats: LivePokerSeatInternal[], fromSeat: number): number | null {
  const n = seats.length;
  for (let i = 1; i <= n; i++) {
    const idx = (fromSeat + i) % n;
    const s = seats[idx];
    if (s && !s.folded && !s.allIn && s.stack > 0) {
      return idx;
    }
  }
  return null;
}

function findNextCanActFrom(seats: LivePokerSeatInternal[], startSeat: number): number | null {
  const s = seats[startSeat];
  if (s && !s.folded && !s.allIn && s.stack > 0) return startSeat;
  return nextActiveSeat(seats, startSeat);
}

function reindexSeats(room: LivePokerRoomState) {
  room.seats.forEach((s, idx) => {
    s.seatIndex = idx;
  });
}

export function createLivePokerRoomState(opts: {
  roomId: string;
  hostId: string;
  hostName: string;
  passcode?: string;
  maxPlayers?: number;
  smallBlind?: number;
  bigBlind?: number;
  startingStack?: number;
}): LivePokerRoomState {
  const now = Date.now();
  const maxPlayers = Math.max(2, Math.min(6, opts.maxPlayers ?? 4));
  const smallBlind = Math.max(1, opts.smallBlind ?? 10);
  const bigBlind = Math.max(smallBlind * 2, opts.bigBlind ?? 20);
  const startingStack = Math.max(bigBlind * 10, opts.startingStack ?? 1000);

  return {
    roomId: opts.roomId,
    version: 1,
    hostId: opts.hostId,
    hostName: opts.hostName,
    passcode: opts.passcode?.trim() || undefined,
    maxPlayers,
    smallBlind,
    bigBlind,
    startingStack,
    status: 'waiting',
    handNumber: 0,
    phase: 'waiting',
    pot: 0,
    currentBet: 0,
    minRaise: bigBlind,
    lastRaiseSize: bigBlind,
    dealerSeat: 0,
    actionSeat: null,
    communityCards: [],
    deck: [],
    seats: [
      {
        seatIndex: 0,
        playerId: opts.hostId,
        displayName: opts.hostName,
        stack: startingStack,
        betThisStreet: 0,
        totalContribution: 0,
        folded: false,
        allIn: false,
        holeCards: [],
        lastActionLabel: null,
        actedThisStreet: false,
      },
    ],
    actionLog: [],
    showdown: null,
    chat: [],
    statusMessage: 'Waiting for at least 2 players to join…',
    createdAt: now,
    updatedAt: now,
  };
}

export function joinLivePokerSeat(
  room: LivePokerRoomState,
  playerId: string,
  displayName: string
): void {
  const existing = room.seats.find((s) => s.playerId === playerId);
  if (existing) {
    existing.displayName = displayName;
    room.updatedAt = Date.now();
    return;
  }
  const norm = displayName.trim().toLowerCase();
  const existingByName = norm
    ? room.seats.find((s) => s.displayName.trim().toLowerCase() === norm)
    : undefined;
  if (existingByName) {
    const oldId = existingByName.playerId;
    existingByName.playerId = playerId;
    existingByName.displayName = displayName;
    if (room.hostId === oldId) {
      room.hostId = playerId;
      room.hostName = displayName;
    }
    room.version++;
    room.updatedAt = Date.now();
    return;
  }
  if (room.seats.length >= room.maxPlayers) {
    throw new Error(
      'This poker table is full. Enter a seated player’s name to take over their seat on this device.'
    );
  }
  const midHand = room.phase !== 'waiting' && room.phase !== 'showdown';
  room.seats.push({
    seatIndex: room.seats.length,
    playerId,
    displayName,
    stack: room.startingStack,
    betThisStreet: 0,
    totalContribution: 0,
    folded: midHand, // sit out until next hand if joining mid-hand
    allIn: false,
    holeCards: [],
    lastActionLabel: midHand ? 'Sitting out (next hand)' : null,
    actedThisStreet: midHand,
  });
  room.version++;
  room.updatedAt = Date.now();
  if (room.phase === 'waiting' && room.seats.length >= 2) {
    room.statusMessage = `${room.seats.length} players seated! Host can deal the first hand.`;
  }
}

export function leaveLivePokerSeat(room: LivePokerRoomState, playerId: string): void {
  const idx = room.seats.findIndex((s) => s.playerId === playerId);
  if (idx === -1) return;

  if (room.phase !== 'waiting' && room.phase !== 'showdown' && !room.seats[idx].folded) {
    room.seats[idx].folded = true;
    room.seats[idx].lastActionLabel = 'Left';
    const remaining = room.seats.filter((s) => !s.folded);
    if (remaining.length === 1) {
      finishByFold(room);
    } else if (room.actionSeat === idx) {
      room.actionSeat = nextActiveSeat(room.seats, idx);
    }
  }

  // Only fully remove seat if hand not actively referencing indices, or waiting/showdown
  if (room.phase === 'waiting' || room.phase === 'showdown') {
    room.seats.splice(idx, 1);
    reindexSeats(room);
    if (room.dealerSeat >= room.seats.length) room.dealerSeat = 0;
    if (room.hostId === playerId && room.seats.length > 0) {
      room.hostId = room.seats[0].playerId;
      room.hostName = room.seats[0].displayName;
    }
    if (room.seats.length < 2) {
      room.phase = 'waiting';
      room.status = 'waiting';
      room.actionSeat = null;
      room.statusMessage = 'Waiting for another player to join…';
    }
  }

  room.version++;
  room.updatedAt = Date.now();
}

function postBlind(room: LivePokerRoomState, seatIdx: number, amount: number, label: string) {
  const s = room.seats[seatIdx];
  const paid = Math.min(s.stack, amount);
  s.stack -= paid;
  s.betThisStreet += paid;
  s.totalContribution += paid;
  room.pot += paid;
  if (s.stack === 0) s.allIn = true;
  s.lastActionLabel = label;
}

export function startLivePokerHand(room: LivePokerRoomState): void {
  if (room.seats.length < 2) {
    throw new Error('Need at least 2 seated players to start a hand.');
  }

  room.handNumber++;
  if (room.handNumber > 1) {
    room.dealerSeat = (room.dealerSeat + 1) % room.seats.length;
  }

  for (const s of room.seats) {
    if (s.stack < room.bigBlind * 2) {
      s.stack = room.startingStack;
    }
    s.betThisStreet = 0;
    s.totalContribution = 0;
    s.folded = false;
    s.allIn = false;
    s.holeCards = [];
    s.lastActionLabel = null;
    s.actedThisStreet = false;
  }

  const deck = shuffleCards(remainingDeck(new Set()));
  for (const s of room.seats) {
    s.holeCards = [deck.pop()!, deck.pop()!];
  }

  room.deck = deck;
  room.communityCards = [];
  room.actionLog = [];
  room.showdown = null;
  room.pot = 0;
  room.currentBet = room.bigBlind;
  room.lastRaiseSize = room.bigBlind;
  room.minRaise = room.bigBlind * 2;
  room.status = 'playing';
  room.phase = 'preflop';

  const sbSeat = getSbSeat(room);
  const bbSeat = getBbSeat(room);
  postBlind(room, sbSeat, room.smallBlind, `SB $${room.smallBlind}`);
  postBlind(room, bbSeat, room.bigBlind, `BB $${room.bigBlind}`);

  const firstActor =
    room.seats.length === 2 ? room.dealerSeat : (bbSeat + 1) % room.seats.length;
  room.actionSeat = findNextCanActFrom(room.seats, firstActor);
  room.statusMessage = `Hand #${room.handNumber} dealt — preflop action live.`;
  room.version++;
  room.updatedAt = Date.now();
}

export function getLiveLegalActions(room: LivePokerRoomState, seatIndex: number): LegalPokerActions {
  const s = room.seats[seatIndex];
  const callAmount = Math.max(0, Math.min(s.stack, room.currentBet - s.betThisStreet));
  const canCheck = room.currentBet <= s.betThisStreet;
  const canFold = !canCheck;
  const canCall = !canCheck && s.stack > 0;
  const maxBetTo = s.betThisStreet + s.stack;
  const canBet = canCheck && s.stack > 0;
  const canRaise = !canCheck && s.stack > callAmount;
  const minRaiseTo = Math.min(
    maxBetTo,
    canCheck ? room.bigBlind : room.currentBet + room.lastRaiseSize
  );

  const oppStacks = room.seats
    .filter((o) => o.seatIndex !== seatIndex && !o.folded)
    .map((o) => o.stack);
  const maxOppStack = oppStacks.length > 0 ? Math.max(...oppStacks) : s.stack;
  const effectiveStack = Math.min(s.stack, maxOppStack);

  return {
    canFold,
    canCheck,
    canCall,
    callAmount,
    canBet,
    canRaise,
    minRaiseTo,
    maxBetTo,
    potOddsPct: computePotOddsPct(callAmount, room.pot),
    spr: computeSpr(effectiveStack, room.pot),
  };
}

function resetStreetBetting(room: LivePokerRoomState) {
  for (const s of room.seats) {
    s.betThisStreet = 0;
    s.actedThisStreet = false;
    if (!s.folded && !s.allIn) {
      s.lastActionLabel = null;
    }
  }
  room.currentBet = 0;
  room.lastRaiseSize = room.bigBlind;
  room.minRaise = room.bigBlind;
}

function buildSidePots(seats: LivePokerSeatInternal[]): { amount: number; eligibleSeats: number[] }[] {
  const levels = [...new Set(seats.map((s) => s.totalContribution).filter((a) => a > 0))].sort(
    (a, b) => a - b
  );
  const pots: { amount: number; eligibleSeats: number[] }[] = [];
  let prev = 0;

  for (const level of levels) {
    const slice = level - prev;
    let amount = 0;
    const eligibleSeats: number[] = [];
    for (const s of seats) {
      if (s.totalContribution >= level) {
        amount += slice;
        if (!s.folded) eligibleSeats.push(s.seatIndex);
      } else if (s.totalContribution > prev) {
        amount += s.totalContribution - prev;
      }
    }
    if (amount > 0 && eligibleSeats.length > 0) {
      pots.push({ amount, eligibleSeats });
    }
    prev = level;
  }
  return pots;
}

function finishByFold(room: LivePokerRoomState) {
  const winner = room.seats.find((s) => !s.folded);
  if (!winner) return;
  const won = room.pot;
  winner.stack += won;
  room.pot = 0;
  room.phase = 'showdown';
  room.actionSeat = null;
  room.showdown = {
    winners: [
      {
        seatIndex: winner.seatIndex,
        name: winner.displayName,
        amountWon: won,
        handName: 'Uncontested',
        description: 'Everyone else folded',
        bestFive: winner.holeCards,
      },
    ],
    pots: [
      {
        amount: won,
        eligibleSeats: [winner.seatIndex],
        winnerSeats: [winner.seatIndex],
        winningHandName: 'Uncontested',
      },
    ],
    netHeroChange: 0,
    revealedArchetypes: {},
    revealedTilt: {},
  };
  room.statusMessage = `${winner.displayName} wins $${won} (everyone else folded).`;
}

function resolveShowdown(room: LivePokerRoomState) {
  // Ensure full 5-card board if players went all-in early
  while (room.communityCards.length < 5 && room.deck.length > 0) {
    room.communityCards.push(room.deck.pop()!);
  }

  const sidePots = buildSidePots(room.seats);
  const evals = new Map<number, ReturnType<typeof evaluateHand>>();
  for (const s of room.seats) {
    if (!s.folded) {
      evals.set(s.seatIndex, evaluateHand([...s.holeCards, ...room.communityCards]));
    }
  }

  const winnings = new Map<number, number>();
  const potBreakdowns: PotBreakdown[] = [];

  for (const sp of sidePots) {
    let bestScore = -1;
    let winnerSeats: number[] = [];
    for (const idx of sp.eligibleSeats) {
      const sc = evals.get(idx)!.score;
      if (sc > bestScore) {
        bestScore = sc;
        winnerSeats = [idx];
      } else if (sc === bestScore) {
        winnerSeats.push(idx);
      }
    }
    const share = Math.floor(sp.amount / winnerSeats.length);
    let rem = sp.amount - share * winnerSeats.length;
    for (const idx of winnerSeats) {
      const extra = rem > 0 ? 1 : 0;
      rem = Math.max(0, rem - 1);
      winnings.set(idx, (winnings.get(idx) ?? 0) + share + extra);
    }
    potBreakdowns.push({
      amount: sp.amount,
      eligibleSeats: sp.eligibleSeats,
      winnerSeats,
      winningHandName: evals.get(winnerSeats[0])?.description,
    });
  }

  const winnersSummary: ShowdownResult['winners'] = [];
  for (const [idx, amt] of winnings.entries()) {
    const s = room.seats[idx];
    s.stack += amt;
    const ev = evals.get(idx)!;
    winnersSummary.push({
      seatIndex: idx,
      name: s.displayName,
      amountWon: amt,
      handName: ev.categoryName,
      description: ev.description,
      bestFive: ev.bestFive,
    });
  }

  room.pot = 0;
  room.phase = 'showdown';
  room.actionSeat = null;
  room.showdown = {
    winners: winnersSummary,
    pots: potBreakdowns,
    netHeroChange: 0,
    revealedArchetypes: {},
    revealedTilt: {},
  };
  room.statusMessage = winnersSummary
    .map((w) => `${w.name} wins $${w.amountWon} with ${w.description}`)
    .join(' | ');
}

function advanceStreetOrShowdown(room: LivePokerRoomState) {
  const nonFolded = room.seats.filter((s) => !s.folded);
  if (nonFolded.length <= 1) {
    finishByFold(room);
    return;
  }

  if (room.phase === 'river') {
    resolveShowdown(room);
    return;
  }

  resetStreetBetting(room);
  if (room.phase === 'preflop') {
    room.communityCards.push(room.deck.pop()!, room.deck.pop()!, room.deck.pop()!);
    room.phase = 'flop';
  } else if (room.phase === 'flop') {
    room.communityCards.push(room.deck.pop()!);
    room.phase = 'turn';
  } else if (room.phase === 'turn') {
    room.communityCards.push(room.deck.pop()!);
    room.phase = 'river';
  }

  const canAct = room.seats.filter((s) => !s.folded && !s.allIn && s.stack > 0);
  if (canAct.length < 2) {
    advanceStreetOrShowdown(room);
    return;
  }

  const postFirst =
    room.seats.length === 2
      ? getBbSeat(room)
      : (room.dealerSeat + 1) % room.seats.length;
  room.actionSeat = findNextCanActFrom(room.seats, postFirst);
  room.statusMessage = `${room.phase.toUpperCase()} dealt.`;
}

export function applyLivePokerAction(
  room: LivePokerRoomState,
  playerId: string,
  action: PokerActionType,
  amount?: number
): void {
  if (
    room.phase === 'waiting' ||
    room.phase === 'showdown' ||
    room.actionSeat === null
  ) {
    throw new Error('No active betting round.');
  }

  const seat = room.seats[room.actionSeat];
  if (!seat || seat.playerId !== playerId) {
    throw new Error('It is not your turn to act.');
  }

  const legal = getLiveLegalActions(room, seat.seatIndex);
  let resolved: PokerActionType = action;
  let delta = 0;

  if (resolved === 'fold') {
    if (legal.canCheck) {
      resolved = 'check';
    } else {
      seat.folded = true;
      seat.lastActionLabel = 'Fold';
    }
  }
  if (resolved === 'check') {
    if (!legal.canCheck) resolved = 'call';
    else seat.lastActionLabel = 'Check';
  }
  if (resolved === 'call') {
    delta = legal.callAmount;
    seat.stack -= delta;
    seat.betThisStreet += delta;
    seat.totalContribution += delta;
    room.pot += delta;
    if (seat.stack === 0) seat.allIn = true;
    seat.lastActionLabel = seat.allIn ? `All-In $${seat.betThisStreet}` : `Call $${delta}`;
  }
  if (resolved === 'bet' || resolved === 'raise' || resolved === 'all_in') {
    let target =
      resolved === 'all_in'
        ? legal.maxBetTo
        : amount !== undefined && Number.isFinite(amount)
        ? Math.round(amount)
        : legal.minRaiseTo;
    target = Math.max(legal.minRaiseTo, Math.min(legal.maxBetTo, target));
    delta = Math.max(0, Math.min(seat.stack, target - seat.betThisStreet));
    const newTotal = seat.betThisStreet + delta;

    if (newTotal <= room.currentBet && seat.stack > 0) {
      resolved = 'call';
    } else {
      const inc = newTotal - room.currentBet;
      if (inc >= room.lastRaiseSize) {
        room.lastRaiseSize = inc;
        for (const other of room.seats) {
          if (other.seatIndex !== seat.seatIndex && !other.folded && !other.allIn) {
            other.actedThisStreet = false;
          }
        }
      }
      room.currentBet = Math.max(room.currentBet, newTotal);
      room.minRaise = room.currentBet + room.lastRaiseSize;
    }

    seat.stack -= delta;
    seat.betThisStreet = newTotal;
    seat.totalContribution += delta;
    room.pot += delta;
    if (seat.stack === 0) {
      seat.allIn = true;
      resolved = 'all_in';
      seat.lastActionLabel = `All-In $${newTotal}`;
    } else {
      seat.lastActionLabel = `${resolved === 'bet' ? 'Bet' : 'Raise'} $${newTotal}`;
    }
  }

  seat.actedThisStreet = true;
  room.actionLog.push({
    street: room.phase as PokerStreet,
    seatIndex: seat.seatIndex,
    actorName: seat.displayName,
    action: resolved,
    amount: delta,
    potAfter: room.pot,
    source: 'hero',
  });

  const nonFolded = room.seats.filter((s) => !s.folded);
  if (nonFolded.length <= 1) {
    finishByFold(room);
  } else {
    const active = room.seats.filter((s) => !s.folded && !s.allIn && s.stack > 0);
    const roundDone =
      active.length === 0 ||
      active.every((s) => s.actedThisStreet && s.betThisStreet === room.currentBet);
    if (roundDone) {
      advanceStreetOrShowdown(room);
    } else {
      room.actionSeat = nextActiveSeat(room.seats, seat.seatIndex);
    }
  }

  room.version++;
  room.updatedAt = Date.now();
}

export function toPublicLivePokerRoom(
  room: LivePokerRoomState,
  viewerPlayerId: string
): LivePokerRoomPublic {
  const viewerSeat = room.seats.find((s) => s.playerId === viewerPlayerId);
  const viewerSeatIndex = viewerSeat ? viewerSeat.seatIndex : null;
  const nonFoldedCount = room.seats.filter((s) => !s.folded).length;
  const sbSeat = room.seats.length >= 2 ? getSbSeat(room) : -1;
  const bbSeat = room.seats.length >= 2 ? getBbSeat(room) : -1;

  const publicSeats: LivePokerSeatPublic[] = room.seats.map((s) => {
    const isYou = s.playerId === viewerPlayerId;
    const showAtShowdown = room.phase === 'showdown' && !s.folded && nonFoldedCount > 1;
    const revealCards = (isYou || showAtShowdown) && s.holeCards.length === 2;

    return {
      seatIndex: s.seatIndex,
      playerId: s.playerId,
      displayName: s.displayName,
      stack: s.stack,
      betThisStreet: s.betThisStreet,
      totalContribution: s.totalContribution,
      folded: s.folded,
      allIn: s.allIn,
      isDealer: s.seatIndex === room.dealerSeat && room.seats.length >= 2,
      isSmallBlind: s.seatIndex === sbSeat,
      isBigBlind: s.seatIndex === bbSeat,
      positionLabel: getPositionLabel(s.seatIndex, room.dealerSeat, room.seats.length),
      holeCards: revealCards ? [...s.holeCards] : null,
      lastActionLabel: s.lastActionLabel,
      isYou,
    };
  });

  const isYourTurn =
    viewerSeatIndex !== null &&
    room.actionSeat === viewerSeatIndex &&
    room.phase !== 'waiting' &&
    room.phase !== 'showdown';

  return {
    roomId: room.roomId,
    version: room.version,
    hostId: room.hostId,
    hostName: room.hostName,
    hasPasscode: Boolean(room.passcode),
    maxPlayers: room.maxPlayers,
    smallBlind: room.smallBlind,
    bigBlind: room.bigBlind,
    startingStack: room.startingStack,
    status: room.status,
    handNumber: room.handNumber,
    phase: room.phase,
    pot: room.pot,
    currentBet: room.currentBet,
    minRaise: room.minRaise,
    dealerSeat: room.dealerSeat,
    actionSeat: room.actionSeat,
    communityCards: [...room.communityCards],
    seats: publicSeats,
    yourSeatIndex: viewerSeatIndex,
    legalActions: isYourTurn ? getLiveLegalActions(room, viewerSeatIndex!) : null,
    actionLog: [...room.actionLog].slice(-40),
    showdown: room.showdown,
    chat: [...room.chat].slice(-30),
    statusMessage: room.statusMessage,
    updatedAt: room.updatedAt,
  };
}
