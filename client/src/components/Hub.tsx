import {
  ArrowRight,
  BrainCircuit,
  Crown,
  Eye,
  Layers,
  Radio,
  ShieldCheck,
  Spade,
  Sparkles,
} from 'lucide-react';
import { CHESS_ARCHETYPES, POKER_ARCHETYPES } from '../../../shared/archetypes';
import type { HealthStatus, UserProfile } from '../../../shared/types';
import type { ActiveTab } from '../App';

interface HubProps {
  health: HealthStatus | null;
  profile: UserProfile | null;
  liveCount?: number;
  onNavigate: (tab: ActiveTab) => void;
}

export function Hub({ health, profile, liveCount = 0, onNavigate }: HubProps) {
  const prog = profile?.progression;
  const pokerDone = prog ? Math.min(prog.pokerHandsAlgorithm, prog.pokerTargetHands) : 0;
  const pokerTarget = prog?.pokerTargetHands ?? 5;
  const chessDone = prog ? Math.min(prog.chessGamesAlgorithm, prog.chessTargetGames) : 0;
  const chessTarget = prog?.chessTargetGames ?? 1;

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-[#111a26] via-[#0e1520] to-[#121923] p-6 sm:p-10">
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-16 w-72 h-72 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium bg-slate-800/80 border border-slate-700/70 text-slate-300">
            <Eye className="w-3.5 h-3.5 text-emerald-400" />
            Physical Deck Poker · Digital Chess · DeepSeek Live Hybrid
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
            Train how you read people under pressure —{' '}
            <span className="text-emerald-400">at the felt</span> and{' '}
            <span className="text-amber-400">across the board</span>.
          </h1>
          <p className="text-slate-300 text-base leading-relaxed max-w-2xl">
            Deal real cards from your deck in <strong className="text-white">Physical-Deck Poker</strong> or battle distinct psychological styles in <strong className="text-white">Digital Chess</strong>. Start against sharp algorithmic archetypes, uncover hidden tells in Mystery Mode, then face live <strong className="text-white">DeepSeek</strong> hybrid opponents grounded by local math and engine evaluation.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              onClick={() => onNavigate('live')}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold text-sm transition cursor-pointer shadow-lg shadow-rose-950/50"
            >
              <Radio className="w-4 h-4" />
              Play Live Human
              {liveCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white text-rose-950 font-bold">
                  {liveCount} open
                </span>
              )}
            </button>
            <button
              onClick={() => onNavigate('poker')}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition cursor-pointer shadow-lg shadow-emerald-950/50"
            >
              <Spade className="w-4 h-4" />
              Poker AI Trainer
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate('chess')}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition cursor-pointer shadow-lg shadow-amber-950/50"
            >
              <Crown className="w-4 h-4" />
              Chess AI Trainer
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Main Game Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <button
          onClick={() => onNavigate('poker')}
          className="text-left group rounded-2xl border border-slate-800 hover:border-emerald-500/45 bg-[#121923] p-6 transition cursor-pointer flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                <Layers className="w-5 h-5 text-emerald-400" />
              </div>
              <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
                Digital + Physical Toggle
              </span>
            </div>
            <h2 className="text-xl font-semibold text-white group-hover:text-emerald-300 transition">
              Poker Trainer (Digital or Physical Deck)
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              No-Limit Texas Hold’em (Heads-Up or 3–6 player table). Defaults to instant Digital Deck — or flip to Physical Deck Mode anytime to deal only your 2 cards and the board (AI holds hidden virtual cards).
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/80">
            <span>HUD Stats · Side Pots · Pot Odds · Showdown Debrief</span>
            <span className="text-emerald-400 font-medium flex items-center gap-1">
              Play <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        <button
          onClick={() => onNavigate('chess')}
          className="text-left group rounded-2xl border border-slate-800 hover:border-amber-500/45 bg-[#121923] p-6 transition cursor-pointer flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                <Crown className="w-5 h-5 text-amber-400" />
              </div>
              <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/25">
                Intent &amp; Prophylaxis
              </span>
            </div>
            <h2 className="text-xl font-semibold text-white group-hover:text-amber-300 transition">
              Digital Chess Interpersonal Trainer
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Face 5 distinct human-like chess styles — Attacker, Fortress, Swindler, Bully, and Tilter. Use the Threat Radar to practice reading intent before moving, and uncover psychological patterns with post-game debriefs.
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/80">
            <span>Drag &amp; Click · Threat Hints · Mystery Mode</span>
            <span className="text-amber-400 font-medium flex items-center gap-1">
              Play <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>
      </section>

      {/* Progression Ladder */}
      <section className="rounded-2xl border border-slate-800 bg-[#121923] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-purple-400" />
            <h2 className="text-lg font-semibold text-white">Training Ladder: Algorithms → DeepSeek Live</h2>
          </div>
          <button
            onClick={() => onNavigate('lab')}
            className="text-xs font-medium text-purple-300 hover:text-purple-200 flex items-center gap-1 cursor-pointer"
          >
            Open Interpersonal Lab <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-emerald-300 font-medium">1. Poker Fundamentals</span>
              <span className="font-mono text-slate-400">{pokerDone}/{pokerTarget} hands</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${Math.round((pokerDone / pokerTarget) * 100)}%` }}
              />
            </div>
            <p className="text-xs text-slate-400">
              Complete hands against algorithmic poker bots to learn VPIP, pressure tells, and value sizing.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-amber-300 font-medium">2. Chess Archetypes</span>
              <span className="font-mono text-slate-400">{chessDone}/{chessTarget} game</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all"
                style={{ width: `${Math.round((chessDone / chessTarget) * 100)}%` }}
              />
            </div>
            <p className="text-xs text-slate-400">
              Finish a game vs an algorithmic chess personality to sharpen threat detection and prophylaxis.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-purple-300 font-medium flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> 3. DeepSeek Live Hybrid
              </span>
              <span className="font-mono text-slate-400">
                {health?.deepseekConfigured ? 'Key Found' : 'Key Missing'}
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {health?.deepseekConfigured
                ? `Connected to ${health.deepseekModel}. You can enable live DeepSeek opponents any time in Poker or Chess setup.`
                : 'Add DEEPSEEK_API_KEY in your root .env file (copy from .env.example) to unlock live DeepSeek opponents and coaching.'}
            </p>
          </div>
        </div>
      </section>

      {/* Archetype Snapshot */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <BrainCircuit className="w-4 h-4" />
            Poker Archetypes
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {Object.values(POKER_ARCHETYPES).map((a) => (
              <div key={a.id} className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3">
                <div className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full border ${a.badgeBg} ${a.badgeText}`}>
                  {a.name}
                </div>
                <p className="text-xs text-slate-400 mt-1.5 leading-snug">{a.tagline}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
            <BrainCircuit className="w-4 h-4" />
            Chess Archetypes
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {Object.values(CHESS_ARCHETYPES).map((a) => (
              <div key={a.id} className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3">
                <div className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full border ${a.badgeBg} ${a.badgeText}`}>
                  {a.name}
                </div>
                <p className="text-xs text-slate-400 mt-1.5 leading-snug">{a.tagline}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
