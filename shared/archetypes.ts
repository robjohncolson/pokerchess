import type { ChessArchetypeId, PokerArchetypeId } from './types.js';

export interface ArchetypeMeta<T extends string> {
  id: T;
  name: string;
  alias: string;
  tagline: string;
  interpersonalTrait: string;
  tells: string[];
  howToExploit: string[];
  accentColor: string;
  badgeBg: string;
  badgeText: string;
}

export const POKER_ARCHETYPES: Record<PokerArchetypeId, ArchetypeMeta<PokerArchetypeId>> = {
  bully: {
    id: 'bully',
    name: 'The Bully',
    alias: 'LAG Maniac',
    tagline: 'Applies relentless pressure to force emotional folds.',
    interpersonalTrait:
      'Weaponizes discomfort and sizing spikes. Assumes most people hate facing big decisions with medium-strength hands.',
    tells: [
      'Very high VPIP & PFR with frequent multi-street barrels',
      'Bets relentlessly when checked to, especially on scary turn/river cards',
      'Table talk pushes urgency or questions your courage',
    ],
    howToExploit: [
      'Tighten your bluffing frequency — they rarely respect small pressure',
      'Widen your bluff-catching range with top/middle pair and good kickers',
      'Mix in check-raises and let them hang themselves with missed draws',
    ],
    accentColor: '#f43f5e',
    badgeBg: 'bg-rose-500/15 border-rose-500/35',
    badgeText: 'text-rose-300',
  },
  nit: {
    id: 'nit',
    name: 'The Nit',
    alias: 'Tight-Passive Rock',
    tagline: 'Protects ego and stack by avoiding marginal risk.',
    interpersonalTrait:
      'Values certainty over edge. Rarely enters pots without clear ammunition and quickly abandons medium holdings under heat.',
    tells: [
      'Low VPIP and very high Fold-to-Bet percentage',
      'Long stretches of folding followed by sudden raises',
      'Cautious, apologetic or matter-of-fact table talk',
    ],
    howToExploit: [
      'Steal blinds aggressively when they are in SB/BB',
      'Continuation-bet dry boards at high frequency',
      'Respect their sudden big raises — fold one-pair hands cleanly',
    ],
    accentColor: '#38bdf8',
    badgeBg: 'bg-sky-500/15 border-sky-500/35',
    badgeText: 'text-sky-300',
  },
  calling_station: {
    id: 'calling_station',
    name: 'The Station',
    alias: 'Loose-Passive Caller',
    tagline: 'Refuses to be bluffed because curiosity beats fold equity.',
    interpersonalTrait:
      'Dislikes feeling fooled. Will pay to see the next card with almost any pair, draw, or Ace-high.',
    tells: [
      'High VPIP, very low PFR and low Aggression Factor',
      'Checks and calls down repeatedly across multiple streets',
      'Rarely raises — when they finally do, it is usually monster strength',
    ],
    howToExploit: [
      'Stop running pure bluffs and semi-bluffs without equity',
      'Value bet thinner and size UP with strong pairs, two pair, and sets',
      'Fold immediately when they wake up with a big river raise',
    ],
    accentColor: '#eab308',
    badgeBg: 'bg-amber-500/15 border-amber-500/35',
    badgeText: 'text-amber-300',
  },
  trapper: {
    id: 'trapper',
    name: 'The Trapper',
    alias: 'Deceptive Slow-Player',
    tagline: 'Disguises strength and punishes over-aggressive assumptions.',
    interpersonalTrait:
      'Thinks one level deeper about how their passive line looks to you. Uses calm checks to invite bluffs.',
    tells: [
      'Suspiciously calm checks on strong boards after entering preflop',
      'Floats flops in position, then fires turn/river when you slow down',
      'Polarized river raises after calling quietly',
    ],
    howToExploit: [
      'Practice pot control — check back vulnerable showdown hands',
      'Don’t autopilot 3-street bluffs when they refuse to fold flop/turn',
      'Notice board textures where they snap-call and reassess river aggression',
    ],
    accentColor: '#a855f7',
    badgeBg: 'bg-purple-500/15 border-purple-500/35',
    badgeText: 'text-purple-300',
  },
  tilter: {
    id: 'tilter',
    name: 'The Tilter',
    alias: 'Emotional Escalator',
    tagline: 'Starts disciplined, unravels fast after bruised pride.',
    interpersonalTrait:
      'Play is tightly coupled to recent outcomes. A single big loss or getting outplayed triggers revenge-driven widening.',
    tells: [
      'Abrupt spike in VPIP, sizing, and aggression after losing a pot',
      'Snappy, defensive, or boastful table talk after a tough hand',
      'Stubborn hero-calls and oversized revenge 3-bets',
    ],
    howToExploit: [
      'Track their emotional state hand-to-hand, not just career averages',
      'Shift from bluffing to calm value extraction once they heat up',
      'Stay composed — don’t match their chaotic sizing or ego battle',
    ],
    accentColor: '#fb923c',
    badgeBg: 'bg-orange-500/15 border-orange-500/35',
    badgeText: 'text-orange-300',
  },
};

export const CHESS_ARCHETYPES: Record<ChessArchetypeId, ArchetypeMeta<ChessArchetypeId>> = {
  attacker: {
    id: 'attacker',
    name: 'The Attacker',
    alias: 'Tactical Romantic',
    tagline: 'Hunts your king and bets on your defensive stress.',
    interpersonalTrait:
      'Prioritizes initiative and psychological momentum over quiet accuracy. Thrives when opponents panic under threats.',
    tells: [
      'Direct pawn storms, early piece jumps toward your king',
      'Chooses forcing checks and gambits over quiet developing moves',
      'Confident table talk emphasizing momentum and danger',
    ],
    howToExploit: [
      'Use prophylaxis — spot and neutralize threats a move early',
      'Castle away from the storm or trade queens to drain their energy',
      'Call their bluffs by calmly calculating forced lines instead of reacting',
    ],
    accentColor: '#f43f5e',
    badgeBg: 'bg-rose-500/15 border-rose-500/35',
    badgeText: 'text-rose-300',
  },
  fortress: {
    id: 'fortress',
    name: 'The Fortress',
    alias: 'Solid Grinder',
    tagline: 'Refuses concessions and waits for your impatience.',
    interpersonalTrait:
      'Emotionally disciplined. Makes you supply all the risk and hopes boredom pushes you to overextend.',
    tells: [
      'Frequent prophylactic pawn moves, piece retreats, and trades',
      'Minimal tactical fireworks; favors clean symmetric structures',
      'Patient, dry table talk that dares you to force something',
    ],
    howToExploit: [
      'Avoid premature sacrifices — stay patient and improve your worst piece',
      'Create two weaknesses across opposite flanks to stretch their defense',
      'Keep tension on the board instead of blindly accepting simplifying trades',
    ],
    accentColor: '#38bdf8',
    badgeBg: 'bg-sky-500/15 border-sky-500/35',
    badgeText: 'text-sky-300',
  },
  swindler: {
    id: 'swindler',
    name: 'The Swindler',
    alias: 'Trap Setter',
    tagline: 'Lays tempting baits disguised as free gifts.',
    interpersonalTrait:
      'Reads greed and autopilot habits. Prefers complicated positions full of subtle double-threats.',
    tells: [
      'Oddly inviting hanging-looking pawns or sharp tactical detours',
      'Builds hidden X-rays, forks, and back-rank traps',
      'Playful, innocent-sounding table talk when setting a snare',
    ],
    howToExploit: [
      'Always ask “What does their last move actually threaten?” before capturing',
      'Double-check tempting free pieces for pins, forks, and discovered attacks',
      'Prefer safe, solid moves that deny tactical chaos',
    ],
    accentColor: '#a855f7',
    badgeBg: 'bg-purple-500/15 border-purple-500/35',
    badgeText: 'text-purple-300',
  },
  bully: {
    id: 'bully',
    name: 'The Bully',
    alias: 'Space Cramp Specialist',
    tagline: 'Pushes you backward and squeezes your breathing room.',
    interpersonalTrait:
      'Takes territory relentlessly to shrink your choices and provoke rushed counterplay.',
    tells: [
      'Ambitious early pawn advances gaining space and kicking pieces',
      'Constant tempo-gaining threats forcing retreats',
      'Assertive table talk highlighting how cramped your side looks',
    ],
    howToExploit: [
      'Target the overextended pawns and holes left behind their push',
      'Trade a pair of minor pieces when cramped to relieve pressure',
      'Strike back cleanly in the center with prepared pawn breaks',
    ],
    accentColor: '#eab308',
    badgeBg: 'bg-amber-500/15 border-amber-500/35',
    badgeText: 'text-amber-300',
  },
  tilter: {
    id: 'tilter',
    name: 'The Tilter',
    alias: 'Volatile Competitor',
    tagline: 'Strong when comfortable; reckless once losing control.',
    interpersonalTrait:
      'Losing material or having an attack stopped triggers ego-driven gambles and sharp overextensions.',
    tells: [
      'Plays cleanly early, then suddenly lurches into risky attacks after setbacks',
      'Refuses drawish simplification when slightly behind',
      'Frustrated or defensive table talk after losing a piece or tempo',
    ],
    howToExploit: [
      'Keep your position tight right after winning material or trading queens',
      'Stay alert — desperate tactical shots can still bite if you relax',
      'Force trades calmly to convert without giving counterplay',
    ],
    accentColor: '#fb923c',
    badgeBg: 'bg-orange-500/15 border-orange-500/35',
    badgeText: 'text-orange-300',
  },
};

export const POKER_ARCHETYPE_LIST: PokerArchetypeId[] = [
  'bully',
  'nit',
  'calling_station',
  'trapper',
  'tilter',
];

export const CHESS_ARCHETYPE_LIST: ChessArchetypeId[] = [
  'attacker',
  'fortress',
  'swindler',
  'bully',
  'tilter',
];

export const OPPONENT_NAMES_BY_POKER_ARCHETYPE: Record<PokerArchetypeId, string[]> = {
  bully: ['Viktor', 'Roxy', 'Knox'],
  nit: ['Arthur', 'Clara', 'Hector'],
  calling_station: ['Benny', 'Margo', 'Gus'],
  trapper: ['Soren', 'Nadia', 'Vesper'],
  tilter: ['Devon', 'Talia', 'Chase'],
};

export const OPPONENT_NAMES_BY_CHESS_ARCHETYPE: Record<ChessArchetypeId, string> = {
  attacker: 'Mikhail "The Storm"',
  fortress: 'Elena "Iron Wall"',
  swindler: 'Kaspar "The Fox"',
  bully: 'Darius "Steamroller"',
  tilter: 'Rico "Short Fuse"',
};
