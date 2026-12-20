import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  EyeOff,
  HelpCircle,
  Layers,
  Radio,
  RefreshCw,
  ScrollText,
  Settings2,
  Spade,
  Sparkles,
  Users,
} from 'lucide-react';
import { POKER_ARCHETYPES, POKER_ARCHETYPE_LIST } from '../../../../shared/archetypes';
import type {
  CardCode,
  DealMode,
  HealthStatus,
  LiveLobbyState,
  OpponentEngine,
  PokerActionType,
  PokerArchetypeId,
  PokerTableState,
  UserProfile,
} from '../../../../shared/types';
import { api } from '../../api';
import { PhysicalCardPicker } from './PhysicalCardPicker';
import { PokerTable } from './PokerTable';
import { HandDebrief } from './HandDebrief';
import { PokerRulesPanel } from './PokerRulesPanel';

interface PokerTrainerProps {
  health: HealthStatus | null;
  profile: UserProfile | null;
  lobby?: LiveLobbyState | null;
  onProfileChange: () => void;
  onOpenLiveLobby?: () => void;
  onJoinRoom?: (roomId: string) => void;
}

export function PokerTrainer({
  health,
  profile,
  lobby,
  onProfileChange,
  onOpenLiveLobby,
  onJoinRoom,
}: PokerTrainerProps) {
  const [state, setState] = useState<PokerTableState | null>(null);
  const [dealMode, setDealMode] = useState<DealMode>('digital');
  const [showPhysicalGuide, setShowPhysicalGuide] = useState<boolean>(false);
  const [showCustomize, setShowCustomize] = useState<boolean>(false);
  const [numPlayers, setNumPlayers] = useState<number>(2);
  const [engine, setEngine] = useState<OpponentEngine>(() =>
    health?.deepseekConfigured ? 'deepseek' : 'algorithm'
  );
  const [engineManuallySet, setEngineManuallySet] = useState(false);
  const [mysteryMode, setMysteryMode] = useState<boolean>(false);
  const [selectedArch, setSelectedArch] = useState<PokerArchetypeId>('bully');
  const [fourColor, setFourColor] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const deepseekReady = health?.deepseekConfigured ?? false;
  const recommendedUnlocked = profile?.progression.deepseekRecommendedUnlocked ?? false;
  const waitingPokerRoom =
    lobby?.openRooms.find((r) => r.gameType === 'poker' && r.status === 'waiting') ?? null;

  useEffect(() => {
    if (!engineManuallySet && health) {
      setEngine(health.deepseekConfigured ? 'deepseek' : 'algorithm');
    }
  }, [health?.deepseekConfigured, engineManuallySet]);

  const startSession = async () => {
    setBusy(true);
    setError(null);
    try {
      const archetypes: PokerArchetypeId[] = [];
      for (let i = 0; i < numPlayers - 1; i++) {
        archetypes.push(
          i === 0 ? selectedArch : POKER_ARCHETYPE_LIST[(i + 1) % POKER_ARCHETYPE_LIST.length]
        );
      }
      const next = await api.createPokerSession({
        dealMode,
        numPlayers,
        engine,
        mysteryMode,
        archetypes: mysteryMode ? undefined : archetypes,
      });
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start poker session.');
    } finally {
      setBusy(false);
    }
  };

  const handlePhysicalCards = async (payload: { cards?: CardCode[]; text?: string }) => {
    if (!state) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.submitPhysicalCards(state.sessionId, payload);
      setState(next);
      if (next.phase === 'showdown') onProfileChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid physical cards.');
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (action: PokerActionType, amount?: number) => {
    if (!state) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.submitPokerAction(state.sessionId, action, amount);
      setState(next);
      if (next.phase === 'showdown') onProfileChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleNewHand = async () => {
    if (!state) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.newPokerHand(state.sessionId);
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not deal next hand.');
    } finally {
      setBusy(false);
    }
  };

  const handleGuessArchetype = async (seatIndex: number, arch: PokerArchetypeId) => {
    if (!state) return;
    const res = await api.guessPokerArchetype(state.sessionId, seatIndex, arch);
    setState(res.state);
    onProfileChange();
  };

  if (!state) {
    return (
      <div className="max-w-2xl mx-auto space-y-5">
        {waitingPokerRoom && onJoinRoom && (
          <div className="rounded-2xl border-2 border-emerald-400/70 bg-emerald-950/50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-white font-bold">
              <Radio className="w-5 h-5 text-emerald-400" />
              {waitingPokerRoom.hostName} is waiting at a live Poker table!
            </div>
            <button
              type="button"
              onClick={() => onJoinRoom(waitingPokerRoom.roomId)}
              className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-sm flex items-center gap-1.5 cursor-pointer"
            >
              Join Friend <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="rounded-3xl border border-slate-700 bg-[#121923] p-7 space-y-5 text-center shadow-xl">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
            <Spade className="w-9 h-9 text-emerald-300" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold text-white">Texas Hold’em Poker</h1>
            <p className="text-base text-slate-300">
              Instant{' '}
              <strong className="text-emerald-300">
                {dealMode === 'digital' ? 'Digital Deck' : 'Physical Deck'}
              </strong>{' '}
              against{' '}
              <strong className="text-amber-300">
                {engine === 'deepseek' ? 'Smart AI (Online)' : 'Built-in Computer'}
              </strong>
              . Rules and hand rankings stay visible while you play.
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
              onClick={startSession}
              className="w-full py-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-bold text-lg flex items-center justify-center gap-2 transition cursor-pointer shadow-lg"
            >
              {busy ? 'Dealing Cards…' : 'Deal Cards & Start'} <ArrowRight className="w-5 h-5" />
            </button>
            {onOpenLiveLobby && (
              <button
                type="button"
                onClick={onOpenLiveLobby}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Users className="w-4 h-4 text-emerald-400" /> Play Live with Friends Instead
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Customize Drawer */}
        <div className="rounded-2xl border border-slate-800 bg-[#0f1620]">
          <button
            type="button"
            onClick={() => setShowCustomize(!showCustomize)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-slate-400" />
              Customize Table, Physical Deck &amp; Options
            </span>
            {showCustomize ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showCustomize && (
            <div className="px-5 pb-6 pt-4 border-t border-slate-800 space-y-5">
              {/* Deal Mode */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Card Dealing Mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDealMode('digital')}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                      dealMode === 'digital'
                        ? 'bg-sky-500/12 border-sky-500/50 text-white'
                        : 'bg-slate-900/50 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-sm flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-sky-400" /> Digital Deck (Default)
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      App shuffles and deals everything instantly.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDealMode('physical')}
                    className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                      dealMode === 'physical'
                        ? 'bg-emerald-500/12 border-emerald-500/50 text-white'
                        : 'bg-slate-900/50 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-sm flex items-center gap-2">
                      <Layers className="w-4 h-4 text-emerald-400" /> Physical Deck Companion
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Deal only your 2 cards and the board — AI holds secret virtual cards.
                    </p>
                  </button>
                </div>

                {dealMode === 'physical' && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-2 text-xs">
                    <div className="font-semibold text-emerald-300">How Physical Deck Mode works (3 easy steps):</div>
                    <ol className="list-decimal list-inside space-y-1 text-slate-300 leading-relaxed">
                      <li>
                        <strong className="text-white">Deal 2 cards to yourself</strong> and type them (e.g. <code className="font-mono text-emerald-300">As Kh</code>) or click the grid.
                      </li>
                      <li>
                        <strong className="text-white">Do NOT deal cards to the AI.</strong> Opponents automatically hold hidden virtual hands from the remaining 50 cards.
                      </li>
                      <li>
                        Deal the real <strong className="text-white">Flop (3), Turn (1), and River (1)</strong> onto your desk and enter them as each street arrives.
                      </li>
                    </ol>
                  </div>
                )}
              </div>

              {/* Table Size */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Table Size (No-Limit Hold’em)
                </label>
                <div className="flex flex-wrap gap-2">
                  {[2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setNumPlayers(n)}
                      className={`px-3.5 py-1.5 rounded-xl text-sm font-medium border transition cursor-pointer ${
                        numPlayers === n
                          ? 'bg-emerald-500 border-emerald-400 text-slate-950 font-semibold'
                          : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {n === 2 ? '1v1' : `${n}-Player`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Opponent Engine */}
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
                          ? 'Preferred online opponent with bluffs & table talk.'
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
                      Fast built-in bots (works with zero internet).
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
                    <strong>Mystery Mode</strong> — hide opponent styles so you must read them live
                  </span>
                </label>

                {!mysteryMode && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {POKER_ARCHETYPE_LIST.map((id) => {
                      const m = POKER_ARCHETYPES[id];
                      const active = selectedArch === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setSelectedArch(id)}
                          className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'bg-slate-800 border-emerald-400/60'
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

  const awaitingPhysical = state.phase.startsWith('awaiting_');

  return (
    <div className="space-y-5">
      {/* Table Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-white">
            {state.dealMode === 'physical' ? 'Physical Deck' : 'Digital'} ·{' '}
            {state.numPlayers === 2 ? 'Heads-Up' : `${state.numPlayers}-Max`} NLHE
          </span>
          <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">
            ${state.smallBlind}/${state.bigBlind}
          </span>
          <span
            className={`text-xs font-medium px-2 py-0.5 rounded-full border ${
              state.engine === 'deepseek'
                ? 'bg-purple-500/15 border-purple-500/35 text-purple-200'
                : 'bg-sky-500/15 border-sky-500/35 text-sky-200'
            }`}
          >
            {state.engine === 'deepseek' ? 'DeepSeek Hybrid' : 'Algorithmic Bots'}
          </span>
          {state.mysteryMode && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200">
              Mystery Mode
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {state.dealMode === 'physical' && (
            <button
              type="button"
              onClick={() => setShowPhysicalGuide(!showPhysicalGuide)}
              className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" /> How to Deal
            </button>
          )}
          <button
            type="button"
            onClick={() => setFourColor(!fourColor)}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            {fourColor ? '4-Color' : '2-Color'}
          </button>
          <button
            type="button"
            onClick={handleNewHand}
            disabled={busy}
            className="text-xs px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-medium cursor-pointer"
          >
            New Hand
          </button>
          <button
            type="button"
            onClick={() => setState(null)}
            className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Setup
          </button>
        </div>
      </div>

      {state.dealMode === 'physical' && showPhysicalGuide && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 px-4 py-3 text-xs text-slate-200 space-y-1">
          <div className="font-semibold text-emerald-300">Physical Deck Tabletop Guide:</div>
          <div>1. Deal <strong>only 2 cards to yourself</strong> and enter them. 2. <strong>Never deal cards to the AI</strong> — it holds hidden virtual cards. 3. Deal Flop (3), Turn (1), and River (1) on your desk as each street arrives (collisions swap silently).</div>
        </div>
      )}

      {state.lastFallbackReason && (
        <div className="flex items-center gap-2 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Fallback to algorithmic engine: {state.lastFallbackReason}</span>
        </div>
      )}

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5 items-start">
        <div className="space-y-4">
          <PokerTable
            state={state}
            fourColor={fourColor}
            acting={busy}
            onAction={handleAction}
            onGuessArchetype={handleGuessArchetype}
          />

          {awaitingPhysical && (
            <PhysicalCardPicker
              phase={state.phase}
              expectedCount={state.expectedPhysicalCardCount}
              usedPhysicalCards={state.usedPhysicalCards}
              fourColor={fourColor}
              onToggleFourColor={() => setFourColor(!fourColor)}
              submitting={busy}
              onSubmitCards={handlePhysicalCards}
            />
          )}

          {state.phase === 'showdown' && (
            <HandDebrief
              state={state}
              deepseekConfigured={deepseekReady}
              onNewHand={handleNewHand}
              onStateChange={setState}
              onProfileChange={onProfileChange}
            />
          )}
        </div>

        {/* Always-Visible Rules + Action Log Sidebar */}
        <div className="space-y-4">
          <PokerRulesPanel
            phase={state.phase}
            currentHandName={state.heroEquityHint?.handName}
          />
          <aside className="rounded-2xl border border-slate-800 bg-[#121923] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <ScrollText className="w-4 h-4 text-emerald-400" />
              Hand Action Log
            </div>
            {state.actionLog.length === 0 ? (
              <p className="text-xs text-slate-500">
                {state.statusMessage ?? 'Actions and table talk will appear here.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                {state.actionLog.map((entry, idx) => (
                  <div
                    key={idx}
                    className="text-xs rounded-lg border border-slate-800/80 bg-slate-900/60 px-2.5 py-2 space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-200">{entry.actorName}</span>
                      <span className="text-[10px] font-mono uppercase text-slate-500">{entry.street}</span>
                    </div>
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-emerald-300 capitalize">
                        {entry.action.replace('_', ' ')}
                        {entry.amount > 0 ? ` $${entry.amount}` : ''}
                      </span>
                      <span className="text-[10px] text-slate-500">pot ${entry.potAfter}</span>
                    </div>
                    {entry.tableTalk && (
                      <div className="text-[11px] italic text-slate-400">“{entry.tableTalk}”</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
