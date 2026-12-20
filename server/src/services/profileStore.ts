import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { OpponentEngine, UserProfile } from '../../../shared/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.VERCEL
  ? '/tmp'
  : path.resolve(__dirname, '../../data');
const PROFILE_PATH = process.env.VERCEL
  ? '/tmp/pokerchess-profile.json'
  : path.join(DATA_DIR, 'profile.json');

const POKER_TARGET_HANDS = 5;
const CHESS_TARGET_GAMES = 1;

function createDefaultProfile(): UserProfile {
  return {
    progression: {
      pokerHandsAlgorithm: 0,
      chessGamesAlgorithm: 0,
      pokerTargetHands: POKER_TARGET_HANDS,
      chessTargetGames: CHESS_TARGET_GAMES,
      deepseekRecommendedUnlocked: false,
      archetypeReadsCorrect: 0,
      archetypeReadsTotal: 0,
    },
    poker: {
      handsPlayed: 0,
      handsWon: 0,
      vpipOpportunities: 0,
      vpipActions: 0,
      pfrActions: 0,
      betsAndRaises: 0,
      calls: 0,
      facedBets: 0,
      foldsToBet: 0,
      netChips: 0,
    },
    chess: {
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      heroMoves: 0,
      intentHintsUsed: 0,
      threatCheckOpportunities: 0,
      threatResponses: 0,
      capturesAndChecks: 0,
    },
    crossGameInsights: [
      'Play a few hands of Poker and a game of Chess against algorithmic opponents to unlock tailored cross-game interpersonal insights.',
    ],
    updatedAt: new Date().toISOString(),
  };
}

function generateCrossGameInsights(profile: UserProfile): string[] {
  const insights: string[] = [];
  const p = profile.poker;
  const c = profile.chess;

  const vpip = p.vpipOpportunities > 0 ? p.vpipActions / p.vpipOpportunities : 0;
  const foldToBet = p.facedBets > 0 ? p.foldsToBet / p.facedBets : 0;
  const pokerAgg = p.calls > 0 ? p.betsAndRaises / p.calls : p.betsAndRaises;
  const chessAgg = c.heroMoves > 0 ? c.capturesAndChecks / c.heroMoves : 0;

  if (p.handsPlayed >= 3) {
    if (foldToBet >= 0.6) {
      insights.push(
        `In Poker you fold ${Math.round(foldToBet * 100)}% of the time when facing a bet — assertive opponents like The Bully can exploit that until you defend wider.`
      );
    } else if (foldToBet <= 0.25 && p.facedBets >= 3) {
      insights.push(
        `In Poker you rarely fold to pressure (${Math.round(foldToBet * 100)}% fold-to-bet) — watch out for Trappers and Nits value-betting heavily into your calls.`
      );
    }
    if (vpip >= 0.55) {
      insights.push(
        `High table involvement (${Math.round(vpip * 100)}% VPIP): you enjoy playing pots. Make sure you distinguish curiosity calls from profitable spots.`
      );
    }
  }

  if (c.heroMoves >= 6) {
    if (chessAgg >= 0.36) {
      insights.push(
        `Your Chess move profile is initiative-heavy (${Math.round(chessAgg * 100)}% captures/checks). Swindlers and Fortresses may try to bait you into forcing prematurely.`
      );
    } else {
      insights.push(
        `Your Chess style leans calm and positional. Against Bullies, look for concrete counter-breaks so you aren't gradually cramped.`
      );
    }
  }

  if (p.handsPlayed >= 3 && c.heroMoves >= 6) {
    if (pokerAgg >= 1.5 && chessAgg >= 0.32) {
      insights.push(
        'Cross-game pattern: You consistently prefer taking initiative in both Poker and Chess. Practice mixing controlled checks/prophylaxis so deceptive players cannot trap you.'
      );
    } else if (pokerAgg < 0.8 && chessAgg < 0.25) {
      insights.push(
        'Cross-game pattern: You favor patient, risk-managed play across both games. Practice selective aggression against Nits and Fortresses to stop leaving value on the table.'
      );
    }
  }

  const prog = profile.progression;
  if (prog.archetypeReadsTotal >= 2) {
    const acc = Math.round((prog.archetypeReadsCorrect / prog.archetypeReadsTotal) * 100);
    insights.push(
      `Interpersonal Read Accuracy: ${acc}% (${prog.archetypeReadsCorrect}/${prog.archetypeReadsTotal}). Keep using Mystery Mode to sharpen live opponent profiling.`
    );
  }

  if (insights.length === 0) {
    insights.push(
      'Keep logging hands and moves! Once you complete a few Poker hands and Chess moves, cross-game behavioral patterns will appear here.'
    );
  }

  return insights;
}

export function loadProfile(): UserProfile {
  try {
    if (!fs.existsSync(PROFILE_PATH)) {
      return createDefaultProfile();
    }
    const raw = fs.readFileSync(PROFILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as UserProfile;
    parsed.progression.pokerTargetHands = POKER_TARGET_HANDS;
    parsed.progression.chessTargetGames = CHESS_TARGET_GAMES;
    parsed.progression.deepseekRecommendedUnlocked =
      parsed.progression.pokerHandsAlgorithm >= POKER_TARGET_HANDS ||
      parsed.progression.chessGamesAlgorithm >= CHESS_TARGET_GAMES;
    parsed.crossGameInsights = generateCrossGameInsights(parsed);
    return parsed;
  } catch {
    return createDefaultProfile();
  }
}

function saveProfile(profile: UserProfile) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    profile.progression.deepseekRecommendedUnlocked =
      profile.progression.pokerHandsAlgorithm >= POKER_TARGET_HANDS ||
      profile.progression.chessGamesAlgorithm >= CHESS_TARGET_GAMES;
    profile.crossGameInsights = generateCrossGameInsights(profile);
    profile.updatedAt = new Date().toISOString();
    fs.writeFileSync(PROFILE_PATH, JSON.stringify(profile, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only environments
  }
}

export function resetProfile(): UserProfile {
  const fresh = createDefaultProfile();
  saveProfile(fresh);
  return fresh;
}

export function recordPokerHandStats(input: {
  engine: OpponentEngine;
  won: boolean;
  netChips: number;
  vpip: boolean;
  pfr: boolean;
  betsAndRaises: number;
  calls: number;
  facedBet: boolean;
  foldedToBet: boolean;
}) {
  const profile = loadProfile();
  if (input.engine === 'algorithm') {
    profile.progression.pokerHandsAlgorithm++;
  }
  profile.poker.handsPlayed++;
  if (input.won) profile.poker.handsWon++;
  profile.poker.netChips += input.netChips;
  profile.poker.vpipOpportunities++;
  if (input.vpip) profile.poker.vpipActions++;
  if (input.pfr) profile.poker.pfrActions++;
  profile.poker.betsAndRaises += input.betsAndRaises;
  profile.poker.calls += input.calls;
  if (input.facedBet) {
    profile.poker.facedBets++;
    if (input.foldedToBet) profile.poker.foldsToBet++;
  }
  saveProfile(profile);
}

export function recordChessMoveStats(input: { isCaptureOrCheck: boolean }) {
  const profile = loadProfile();
  profile.chess.heroMoves++;
  if (input.isCaptureOrCheck) profile.chess.capturesAndChecks++;
  saveProfile(profile);
}

export function recordChessIntentHint() {
  const profile = loadProfile();
  profile.chess.intentHintsUsed++;
  saveProfile(profile);
}

export function recordChessGameResult(input: {
  engine: OpponentEngine;
  result: 'hero' | 'opponent' | 'draw';
}) {
  const profile = loadProfile();
  if (input.engine === 'algorithm') {
    profile.progression.chessGamesAlgorithm++;
  }
  profile.chess.gamesPlayed++;
  if (input.result === 'hero') profile.chess.wins++;
  else if (input.result === 'opponent') profile.chess.losses++;
  else profile.chess.draws++;
  saveProfile(profile);
}

export function recordArchetypeGuess(correct: boolean) {
  const profile = loadProfile();
  profile.progression.archetypeReadsTotal++;
  if (correct) profile.progression.archetypeReadsCorrect++;
  saveProfile(profile);
}
