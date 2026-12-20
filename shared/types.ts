export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';
export type Suit = 's' | 'h' | 'd' | 'c';
export type CardCode = `${Rank}${Suit}`;

export type PokerArchetypeId = 'bully' | 'nit' | 'calling_station' | 'trapper' | 'tilter';
export type ChessArchetypeId = 'attacker' | 'fortress' | 'swindler' | 'bully' | 'tilter';
export type OpponentEngine = 'algorithm' | 'deepseek';
export type DealMode = 'physical' | 'digital';

export type PokerPhase =
  | 'awaiting_hero_cards'
  | 'preflop'
  | 'awaiting_flop'
  | 'flop'
  | 'awaiting_turn'
  | 'turn'
  | 'awaiting_river'
  | 'river'
  | 'showdown';

export type PokerStreet = 'preflop' | 'flop' | 'turn' | 'river';

export type PokerActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in';

export interface LegalPokerActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canBet: boolean;
  canRaise: boolean;
  minRaiseTo: number;
  maxBetTo: number;
  potOddsPct: number;
  spr: number;
}

export interface OpponentHudStats {
  handsPlayed: number;
  vpipPct: number;
  pfrPct: number;
  aggressionFactor: number;
  foldToBetPct: number;
  showdownWins: number;
}

export interface PokerPlayerPublic {
  seatIndex: number;
  name: string;
  isHero: boolean;
  archetype: PokerArchetypeId | null; // null while hidden in Mystery Mode
  mysteryHidden: boolean;
  guessedArchetype?: PokerArchetypeId;
  guessCorrect?: boolean;
  stack: number;
  betThisStreet: number;
  totalContribution: number;
  folded: boolean;
  allIn: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  positionLabel: string;
  holeCards: CardCode[] | null; // visible for Hero or at showdown
  lastActionLabel: string | null;
  tableTalk: string | null;
  tableTalkEngine?: OpponentEngine;
  tiltLevel: number | null; // hidden during hand unless debriefed/showdown
  hud: OpponentHudStats;
}

export interface PokerActionRecord {
  street: PokerStreet;
  seatIndex: number;
  actorName: string;
  action: PokerActionType;
  amount: number;
  potAfter: number;
  tableTalk?: string;
  source: 'hero' | 'algorithm' | 'deepseek';
}

export interface PotBreakdown {
  amount: number;
  eligibleSeats: number[];
  winnerSeats: number[];
  winningHandName?: string;
}

export interface ShowdownResult {
  winners: {
    seatIndex: number;
    name: string;
    amountWon: number;
    handName: string;
    description: string;
    bestFive: CardCode[];
  }[];
  pots: PotBreakdown[];
  netHeroChange: number;
  revealedArchetypes: Record<number, PokerArchetypeId>;
  revealedTilt: Record<number, number>;
  heroHandName?: string;
}

export interface PokerTableState {
  sessionId: string;
  dealMode: DealMode;
  engine: OpponentEngine;
  mysteryMode: boolean;
  numPlayers: number;
  handNumber: number;
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
  phase: PokerPhase;
  street: PokerStreet | null;
  pot: number;
  currentBet: number;
  minRaise: number;
  dealerSeat: number;
  actionSeat: number | null;
  communityCards: CardCode[];
  usedPhysicalCards: CardCode[];
  expectedPhysicalCardCount: number;
  players: PokerPlayerPublic[];
  actionLog: PokerActionRecord[];
  legalActions: LegalPokerActions | null;
  showdown: ShowdownResult | null;
  lastFallbackReason: string | null;
  statusMessage: string | null;
  heroEquityHint?: {
    handName: string;
    draws: string[];
    boardTexture: string;
  } | null;
}

export interface DebriefReport {
  source: 'algorithm' | 'deepseek';
  summary: string;
  whatYourLineSignaled: string;
  opponentRead: string;
  exploitativeAdjustment: string;
  keyTakeaway: string;
}

export interface ChessCandidateMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  evalCp: number;
  tags: string[];
  summary: string;
}

export interface ChessMoveRecord {
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  fen: string;
  evalCp: number;
  tableTalk?: string;
  hiddenIntent?: string;
  psychologicalRead?: string;
  tags?: string[];
  source: 'hero' | 'algorithm' | 'deepseek';
}

export interface ChessThreatHint {
  dangerLevel: 'low' | 'medium' | 'high' | 'critical';
  headline: string;
  threats: string[];
  prophylaxisPrompt: string;
}

export interface ChessGameState {
  gameId: string;
  fen: string;
  heroColor: 'w' | 'b';
  turn: 'w' | 'b';
  archetype: ChessArchetypeId | null; // hidden in Mystery Mode until guess/game over
  mysteryMode: boolean;
  guessedArchetype?: ChessArchetypeId;
  guessCorrect?: boolean;
  engine: OpponentEngine;
  opponentName: string;
  status: 'active' | 'checkmate' | 'stalemate' | 'draw';
  winner: 'hero' | 'opponent' | 'draw' | null;
  inCheck: boolean;
  evalCp: number; // positive = White advantage
  moveHistory: ChessMoveRecord[];
  lastMove: { from: string; to: string } | null;
  legalMoves: { from: string; to: string; san: string; promotion?: string }[];
  capturedByHero: string[];
  capturedByOpponent: string[];
  materialDelta: number; // positive = Hero ahead
  opponentTableTalk: string | null;
  opponentTableTalkEngine?: OpponentEngine;
  tiltLevel: number | null; // shown after game over or guess
  lastFallbackReason: string | null;
  revealedArchetype?: ChessArchetypeId;
}

export interface HealthStatus {
  ok: boolean;
  deepseekConfigured: boolean;
  deepseekModel: string;
  deepseekBaseUrl: string;
}

export interface ProgressionStatus {
  pokerHandsAlgorithm: number;
  chessGamesAlgorithm: number;
  pokerTargetHands: number;
  chessTargetGames: number;
  deepseekRecommendedUnlocked: boolean;
  archetypeReadsCorrect: number;
  archetypeReadsTotal: number;
}

export interface UserProfile {
  progression: ProgressionStatus;
  poker: {
    handsPlayed: number;
    handsWon: number;
    vpipOpportunities: number;
    vpipActions: number;
    pfrActions: number;
    betsAndRaises: number;
    calls: number;
    facedBets: number;
    foldsToBet: number;
    netChips: number;
  };
  chess: {
    gamesPlayed: number;
    wins: number;
    losses: number;
    draws: number;
    heroMoves: number;
    intentHintsUsed: number;
    threatCheckOpportunities: number;
    threatResponses: number;
    capturesAndChecks: number;
  };
  crossGameInsights: string[];
  updatedAt: string;
}

// --- Live Human-vs-Human Matchmaking DTOs ---

export type LivePlayerStatus = 'browsing' | 'open_chess' | 'open_poker' | 'in_game';

export interface LobbyPresence {
  playerId: string;
  displayName: string;
  status: LivePlayerStatus;
  note?: string;
  updatedAt: number;
}

export interface OpenRoomListing {
  roomId: string;
  gameType: 'chess' | 'poker';
  hostName: string;
  hasPasscode: boolean;
  playerCount: number;
  maxPlayers: number;
  status: 'waiting' | 'active';
  createdAt: number;
  updatedAt: number;
}

export interface LiveChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface LiveChallenge {
  id: string;
  fromPlayerId: string;
  fromName: string;
  toPlayerId: string;
  gameType: 'chess' | 'poker';
  roomId: string;
  createdAt: number;
}

export interface LiveLobbyState {
  onlinePlayers: LobbyPresence[];
  openRooms: OpenRoomListing[];
  challenges: LiveChallenge[];
  notifyConfigured: boolean;
  ntfyTopicMasked?: string;
  hasWebhook?: boolean;
}

export interface LiveChessPlayerRef {
  playerId: string;
  displayName: string;
}

export interface LiveChessRoomPublic {
  roomId: string;
  version: number;
  hostId: string;
  hostName: string;
  hasPasscode: boolean;
  status: 'waiting' | 'active' | 'checkmate' | 'stalemate' | 'draw' | 'resigned';
  winnerColor: 'w' | 'b' | 'draw' | null;
  whitePlayer: LiveChessPlayerRef | null;
  blackPlayer: LiveChessPlayerRef | null;
  yourColor: 'w' | 'b' | 'spectator';
  fen: string;
  turn: 'w' | 'b';
  inCheck: boolean;
  evalCp: number;
  lastMove: { from: string; to: string } | null;
  legalMoves: { from: string; to: string; san: string; promotion?: string }[];
  moveHistory: ChessMoveRecord[];
  capturedByWhite: string[];
  capturedByBlack: string[];
  materialDeltaForYou: number;
  chat: LiveChatMessage[];
  rematchVotes: string[];
  updatedAt: number;
}

export interface LivePokerSeatPublic {
  seatIndex: number;
  playerId: string;
  displayName: string;
  stack: number;
  betThisStreet: number;
  totalContribution: number;
  folded: boolean;
  allIn: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  positionLabel: string;
  holeCards: CardCode[] | null;
  lastActionLabel: string | null;
  isYou: boolean;
}

export interface LivePokerRoomPublic {
  roomId: string;
  version: number;
  hostId: string;
  hostName: string;
  hasPasscode: boolean;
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
  dealerSeat: number;
  actionSeat: number | null;
  communityCards: CardCode[];
  seats: LivePokerSeatPublic[];
  yourSeatIndex: number | null;
  legalActions: LegalPokerActions | null;
  actionLog: PokerActionRecord[];
  showdown: ShowdownResult | null;
  chat: LiveChatMessage[];
  statusMessage: string | null;
  updatedAt: number;
}
