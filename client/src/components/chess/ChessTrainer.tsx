import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Crown,
  Eye,
  EyeOff,
  Flame,
  FlipVertical2,
  MessageSquare,
  Radio,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { CHESS_ARCHETYPES, CHESS_ARCHETYPE_LIST } from '../../../../shared/archetypes';
import type {
  ChessArchetypeId,
  ChessGameState,
  ChessThreatHint,
  DebriefReport,
  HealthStatus,
  LiveLobbyState,
  OpponentEngine,
  UserProfile,
} from '../../../../shared/types';
import { api } from '../../api';
import { ChessBoard } from './ChessBoard';

interface ChessTrainerProps {
  health: HealthStatus | null;
  profile: UserProfile | null;
  lobby?: LiveLobbyState | null;
  onProfileChange: () => void;
  onOpenLiveLobby?: () => void;
  onJoinRoom?: (roomId: string) => void;
}

const CAPTURED_SYMBOL: Record<string, string> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

export function ChessTrainer({
  health,
  profile,
  lobby,
  onProfileChange,
  onOpenLiveLobby,
  onJoinRoom,
}: ChessTrainerProps) {
  const [game, setGame] = useState<ChessGameState | null>(null);
  const [heroColor, setHeroColor] = useState<'w' | 'b'>('w');
  const [archetype, setArchetype] = useState<ChessArchetypeId>('attacker');
  const [engine, setEngine] = useState<OpponentEngine>(() =>
    health?.deepseekConfigured ? 'deepseek' : 'algorithm'
  );
  const [engineManuallySet, setEngineManuallySet] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [mysteryMode, setMysteryMode] = useState<boolean>(false);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [threatHint, setThreatHint] = useState<ChessThreatHint | null>(null);
  const [debrief, setDebrief] = useState<DebriefReport | null>(null);
  const [loadingDebrief, setLoadingDebrief] = useState<boolean>(false);

  const deepseekReady = health?.deepseekConfigured ?? false;
  const recommendedUnlocked = profile?.progression.deepseekRecommendedUnlocked ?? false;
  const waitingChessRoom =
    lobby?.openRooms.find((r) => r.gameType === 'chess' && r.status === 'waiting') ?? null;

  useEffect(() => {
    if (!engineManuallySet && health) {
      setEngine(health.deepseekConfigured ? 'deepseek' : 'algorithm');
    }
  }, [health?.deepseekConfigured, engineManuallySet]);

  const startGame = async () => {
    setBusy(true);
    setError(null);
    setThreatHint(null);
    setDebrief(null);
    try {
      const next = await api.createChessGame({
        heroColor,
        archetype: mysteryMode ? undefined : archetype,
        engine,
        mysteryMode,
      });
      setGame(next);
      setFlipped(heroColor === 'b');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start chess game.');
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (from: string, to: string, promotion?: string) => {
    if (!game) return;
    setBusy(true);
    setError(null);
    setThreatHint(null);
    try {
      const next = await api.submitChessMove(game.gameId, from, to, promotion);
      setGame(next);
      if (next.status !== 'active') onProfileChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Illegal move.');
    } finally {
      setBusy(false);
    }
  };

  const handleReadIntent = async () => {
    if (!game) return;
    try {
      const hint = await api.getChessIntentHint(game.gameId);
      setThreatHint(hint);
    } catch {
      // ignore
    }
  };

  const handleGuessArchetype = async (arch: ChessArchetypeId) => {
    if (!game) return;
    const res = await api.guessChessArchetype(game.gameId, arch);
    setGame(res.state);
    onProfileChange();
  };

  const handleDebrief = async (useDeepSeek: boolean) => {
    if (!game) return;
    setLoadingDebrief(true);
    try {
      const report = await api.getChessDebrief(game.gameId, useDeepSeek);
      setDebrief(report);
    } finally {
      setLoadingDebrief(false);
    }
  };

  if (!game) {
    return (
      <div className="max-w-2xl mx-auto space-y-5">
        {waitingChessRoom && onJoinRoom && (
          <div className="rounded-2xl border-2 border-emerald-400/70 bg-emerald-950/50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-white font-bold">
              <Radio className="w-5 h-5 text-emerald-400" />
              {waitingChessRoom.hostName} is waiting for a live Chess game!
            </div>
            <button
              type="button"
              onClick={() => onJoinRoom(waitingChessRoom.roomId)}
              className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-sm flex items-center gap-1.5 cursor-pointer"
            >
              Join Friend <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="rounded-3xl border border-slate-700 bg-[#121923] p-7 space-y-5 text-center shadow-xl">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
            <Crown className="w-9 h-9 text-amber-300" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold text-white">Chess</h1>
            <p className="text-base text-slate-300">
              Start a game right away against{' '}
              <strong className="text-amber-300">
                {engine === 'deepseek' ? 'Smart AI (Online)' : 'Built-in Computer'}
              </strong>
              , or invite a friend to play live.
            </p>
          </div>

          {error && (
            <div className="text-sm text-rose-200 bg-rose-500/15 border border-rose-500/40 rounded-xl px-4 py-2.5 text-left">
              {error}
            </div>
          )}

          <div className="space-y-3 max-w-md mx-auto">
            <button
              type="button"
              disabled={busy}
              onClick={startGame}
              className="w-full py-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold text-lg flex items-center justify-center gap-2 transition cursor-pointer shadow-lg"
            >
              {busy ? 'Starting Game…' : 'Start Chess Game'} <ArrowRight className="w-5 h-5" />
            </button>
            {onOpenLiveLobby && (
              <button
                type="button"
                onClick={onOpenLiveLobby}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Users className="w-4 h-4 text-emerald-400" /> Invite a Friend Instead
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Advanced / Customize Drawer */}
        <div className="rounded-2xl border border-slate-800 bg-[#0f1620]">
          <button
            type="button"
            onClick={() => setShowCustomize(!showCustomize)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-slate-400" />
              Customize Opponent &amp; Options
            </span>
            {showCustomize ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showCustomize && (
            <div className="px-5 pb-6 pt-4 border-t border-slate-800 space-y-5">
              {/* Side Selection */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Your Side
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setHeroColor('w')}
                    className={`p-3 rounded-xl border font-medium text-sm transition cursor-pointer ${
                      heroColor === 'w'
                        ? 'bg-slate-100 text-slate-950 border-white font-semibold'
                        : 'bg-slate-900/50 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    ♔ White (First Move)
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroColor('b')}
                    className={`p-3 rounded-xl border font-medium text-sm transition cursor-pointer ${
                      heroColor === 'b'
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/60 font-semibold'
                        : 'bg-slate-900/50 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    ♚ Black (Respond)
                  </button>
                </div>
              </div>

              {/* Engine */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Opponent Brain
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEngineManuallySet(true);
                      setEngine('deepseek');
                    }}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                      engine === 'deepseek'
                        ? 'bg-purple-500/15 border-purple-500/45 text-white'
                        : 'bg-slate-900/50 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-sm flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-purple-400" /> Smart AI (DeepSeek)
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {deepseekReady
                        ? recommendedUnlocked
                          ? 'Preferred online opponent with table talk & strategy.'
                          : 'Connected & ready! Falls back offline automatically.'
                        : 'Needs API key (auto-falls back to offline computer).'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEngineManuallySet(true);
                      setEngine('algorithm');
                    }}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                      engine === 'algorithm'
                        ? 'bg-sky-500/12 border-sky-500/45 text-white'
                        : 'bg-slate-900/50 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-sm flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-sky-400" /> Offline Computer
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Fast built-in engine (works with zero internet).
                    </p>
                  </button>
                </div>
              </div>

              {/* Mystery Mode + Archetype */}
              <div className="space-y-3">
                <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mysteryMode}
                    onChange={(e) => setMysteryMode(e.target.checked)}
                    className="w-4 h-4 rounded accent-purple-500"
                  />
                  <EyeOff className="w-4 h-4 text-purple-400" />
                  <span>
                    <strong>Mystery Mode</strong> — hide opponent style until you diagnose them
                  </span>
                </label>

                {!mysteryMode && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {CHESS_ARCHETYPE_LIST.map((id) => {
                      const m = CHESS_ARCHETYPES[id];
                      const active = archetype === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setArchetype(id)}
                          className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'bg-slate-800 border-amber-400/65'
                              : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full border ${m.badgeBg} ${m.badgeText}`}>
                            {m.name}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">{m.tagline}</p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const revealedId = game.archetype ?? game.revealedArchetype;
  const archMeta = revealedId ? CHESS_ARCHETYPES[revealedId] : null;
  const isHeroTurn = game.status === 'active' && game.turn === game.heroColor && !busy;

  // Format move history into pairs (White, Black)
  const movePairs: { num: number; white?: string; black?: string }[] = [];
  for (let i = 0; i < game.moveHistory.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      white: game.moveHistory[i]?.san,
      black: game.moveHistory[i + 1]?.san,
    });
  }

  // Eval bar clamp [-600, +600] cp from Hero's perspective
  const heroEvalCp = game.heroColor === 'w' ? game.evalCp : -game.evalCp;
  const clamped = Math.max(-600, Math.min(600, heroEvalCp));
  const evalPct = Math.round(((clamped + 600) / 1200) * 100);

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-white">{game.opponentName}</span>
          {archMeta && (
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${archMeta.badgeBg} ${archMeta.badgeText}`}>
              {archMeta.name}
            </span>
          )}
          <span
            className={`text-xs font-medium px-2 py-0.5 rounded-full border ${
              game.engine === 'deepseek'
                ? 'bg-purple-500/15 border-purple-500/35 text-purple-200'
                : 'bg-sky-500/15 border-sky-500/35 text-sky-200'
            }`}
          >
            {game.engine === 'deepseek' ? 'DeepSeek Hybrid' : 'Algorithmic'}
          </span>
          {game.tiltLevel !== null && game.tiltLevel >= 40 && (
            <span className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/35 text-orange-300">
              <Flame className="w-3 h-3" /> Tilt {game.tiltLevel}%
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFlipped(!flipped)}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            <FlipVertical2 className="w-3.5 h-3.5" /> Flip
          </button>
          <button
            type="button"
            onClick={startGame}
            disabled={busy}
            className="text-xs px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-medium cursor-pointer"
          >
            New Game
          </button>
          <button
            type="button"
            onClick={() => setGame(null)}
            className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Setup
          </button>
        </div>
      </div>

      {game.lastFallbackReason && (
        <div className="flex items-center gap-2 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Fallback to algorithmic engine: {game.lastFallbackReason}</span>
        </div>
      )}

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2">
          {error}
        </div>
      )}

      <div
        className={`rounded-2xl px-5 py-3 text-base font-bold border-2 ${
          game.status !== 'active'
            ? 'bg-amber-500/20 border-amber-400 text-amber-100'
            : isHeroTurn
            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
            : 'bg-slate-900/80 border-slate-700 text-slate-300'
        }`}
      >
        {game.status !== 'active'
          ? `Game Over — ${game.status.toUpperCase()} (${game.winner ?? 'draw'})`
          : busy
          ? `${game.opponentName} is thinking…`
          : isHeroTurn
          ? 'YOUR TURN — Tap a piece, then tap a green dot to move'
          : `Waiting for ${game.opponentName}…`}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,560px)_1fr] gap-6 items-start">
        {/* Board Column */}
        <div className="space-y-3">
          {/* Opponent material bar */}
          <div className="flex items-center justify-between text-xs text-slate-400 px-1">
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-200">{game.opponentName}</span>
              <span className="text-slate-400 tracking-tighter">
                {game.capturedByOpponent.map((s, i) => (
                  <span key={i}>{CAPTURED_SYMBOL[s] ?? s}</span>
                ))}
              </span>
            </div>
            {game.materialDelta < 0 && (
              <span className="font-mono text-rose-300">+{Math.abs(game.materialDelta)}</span>
            )}
          </div>

          <ChessBoard
            fen={game.fen}
            heroColor={game.heroColor}
            flipped={flipped}
            interactive={isHeroTurn}
            inCheck={game.inCheck}
            lastMove={game.lastMove}
            legalMoves={game.legalMoves}
            onMove={handleMove}
          />

          {/* Hero material bar */}
          <div className="flex items-center justify-between text-xs text-slate-400 px-1">
            <div className="flex items-center gap-2">
              <span className="font-medium text-white">You ({game.heroColor === 'w' ? 'White' : 'Black'})</span>
              <span className="text-slate-300 tracking-tighter">
                {game.capturedByHero.map((s, i) => (
                  <span key={i}>{CAPTURED_SYMBOL[s] ?? s}</span>
                ))}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {game.materialDelta > 0 && (
                <span className="font-mono text-emerald-300">+{game.materialDelta}</span>
              )}
              <span className="font-mono text-slate-400">
                {busy
                  ? 'Opponent thinking…'
                  : game.status !== 'active'
                  ? `${game.status.toUpperCase()} (${game.winner ?? 'draw'})`
                  : isHeroTurn
                  ? 'Your turn'
                  : 'Waiting'}
              </span>
            </div>
          </div>

          {/* Advantage Meter */}
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden flex">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all duration-300"
                style={{ width: `${evalPct}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] font-mono text-slate-500">
              <span>Opponent</span>
              <span>Eval: {heroEvalCp >= 0 ? '+' : ''}{(heroEvalCp / 100).toFixed(1)}</span>
              <span>You</span>
            </div>
          </div>
        </div>

        {/* Interpersonal Side Panel */}
        <div className="space-y-4">
          {/* Table Talk Bubble */}
          {game.opponentTableTalk && (
            <div className="rounded-2xl border border-slate-700/80 bg-slate-900/85 p-4 space-y-1 animate-bubble-in">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {game.opponentTableTalkEngine === 'deepseek' ? (
                  <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                ) : (
                  <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                )}
                {game.opponentName} says
              </div>
              <p className="text-sm text-slate-100 italic leading-relaxed">
                “{game.opponentTableTalk}”
              </p>
            </div>
          )}

          {/* Read Opponent Intent / Threat Radar */}
          <div className="rounded-2xl border border-slate-800 bg-[#121923] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                Read Opponent Intent
              </div>
              <button
                type="button"
                disabled={game.status !== 'active' || game.turn !== game.heroColor}
                onClick={handleReadIntent}
                className="flex items-center gap-1 text-xs px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 border border-amber-500/35 text-amber-200 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Scan Threats
              </button>
            </div>
            {threatHint ? (
              <div className="space-y-2 text-xs">
                <div
                  className={`font-semibold ${
                    threatHint.dangerLevel === 'critical' || threatHint.dangerLevel === 'high'
                      ? 'text-rose-300'
                      : threatHint.dangerLevel === 'medium'
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {threatHint.headline}
                </div>
                <ul className="space-y-1 text-slate-300 list-disc list-inside">
                  {threatHint.threats.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
                <p className="text-slate-400 italic border-t border-slate-800 pt-2">
                  {threatHint.prophylaxisPrompt}
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Before moving, practice prophylaxis — scan for your opponent’s immediate threats without revealing the exact engine move.
              </p>
            )}
          </div>

          {/* Mystery Mode Guess */}
          {game.mysteryMode && game.guessCorrect === undefined && (
            <div className="rounded-2xl border border-purple-500/35 bg-purple-950/20 p-4 space-y-2.5">
              <div className="text-xs font-semibold text-purple-200">
                Mystery Opponent — Who are you playing?
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CHESS_ARCHETYPE_LIST.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleGuessArchetype(id)}
                    className="text-xs px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-purple-400 text-slate-200 cursor-pointer"
                  >
                    {CHESS_ARCHETYPES[id].name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {game.guessCorrect !== undefined && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                game.guessCorrect
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                  : 'bg-rose-500/12 border-rose-500/35 text-rose-200'
              }`}
            >
              {game.guessCorrect ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span>
                {game.guessCorrect
                  ? `Read nailed! They were ${archMeta?.name}.`
                  : `Actual archetype: ${archMeta?.name}.`}
              </span>
            </div>
          )}

          {/* Move History */}
          <div className="rounded-2xl border border-slate-800 bg-[#121923] p-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Move List
            </div>
            {movePairs.length === 0 ? (
              <p className="text-xs text-slate-500">Make your opening move on the board.</p>
            ) : (
              <div className="max-h-48 overflow-y-auto pr-1 space-y-1 font-mono text-xs">
                {movePairs.map((pair) => (
                  <div
                    key={pair.num}
                    className="grid grid-cols-[32px_1fr_1fr] gap-2 px-2 py-1 rounded bg-slate-900/50"
                  >
                    <span className="text-slate-500">{pair.num}.</span>
                    <span className="text-slate-100">{pair.white ?? ''}</span>
                    <span className="text-slate-300">{pair.black ?? ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Psychological Debrief */}
          <div className="rounded-2xl border border-slate-800 bg-[#121923] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Psychological Debrief
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={loadingDebrief}
                  onClick={() => handleDebrief(false)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  Quick
                </button>
                <button
                  type="button"
                  disabled={loadingDebrief || !deepseekReady}
                  onClick={() => handleDebrief(true)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 disabled:opacity-40 border border-purple-500/40 text-purple-200 cursor-pointer"
                >
                  {loadingDebrief ? 'Analyzing…' : 'DeepSeek'}
                </button>
              </div>
            </div>
            {debrief ? (
              <div className="space-y-2 text-xs">
                <p className="text-slate-200 leading-relaxed">{debrief.summary}</p>
                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase text-slate-400">Your Pressure Signal</div>
                  <p className="text-slate-300 mt-0.5">{debrief.whatYourLineSignaled}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase text-emerald-400">How to Exploit</div>
                  <p className="text-emerald-200 mt-0.5">{debrief.exploitativeAdjustment}</p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Available anytime mid-game or post-game to see how you are reacting to your opponent’s style.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
