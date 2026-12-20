import { useEffect, useState } from 'react';
import { HelpCircle, MessageSquare, Sparkles } from 'lucide-react';
import { POKER_ARCHETYPES, POKER_ARCHETYPE_LIST } from '../../../../shared/archetypes';
import type {
  PokerActionType,
  PokerArchetypeId,
  PokerPlayerPublic,
  PokerTableState,
} from '../../../../shared/types';
import { PlayingCard } from './PlayingCard';

interface PokerTableProps {
  state: PokerTableState;
  fourColor: boolean;
  acting: boolean;
  onAction: (action: PokerActionType, amount?: number) => Promise<void>;
  onGuessArchetype: (seatIndex: number, arch: PokerArchetypeId) => Promise<void>;
}

// Percentage coordinates (top, left) around an oval table for each seat index (Hero = seat 0 bottom)
function getSeatPositions(numPlayers: number): { top: string; left: string }[] {
  if (numPlayers === 2) {
    return [
      { top: '86%', left: '50%' }, // Hero
      { top: '14%', left: '50%' }, // Villain HU
    ];
  }
  if (numPlayers === 3) {
    return [
      { top: '86%', left: '50%' },
      { top: '20%', left: '24%' },
      { top: '20%', left: '76%' },
    ];
  }
  if (numPlayers === 4) {
    return [
      { top: '86%', left: '50%' },
      { top: '50%', left: '12%' },
      { top: '14%', left: '50%' },
      { top: '50%', left: '88%' },
    ];
  }
  if (numPlayers === 5) {
    return [
      { top: '86%', left: '50%' },
      { top: '62%', left: '12%' },
      { top: '18%', left: '26%' },
      { top: '18%', left: '74%' },
      { top: '62%', left: '88%' },
    ];
  }
  // 6-max
  return [
    { top: '86%', left: '50%' },
    { top: '64%', left: '11%' },
    { top: '22%', left: '19%' },
    { top: '12%', left: '50%' },
    { top: '22%', left: '81%' },
    { top: '64%', left: '89%' },
  ];
}

export function PokerTable({
  state,
  fourColor,
  acting,
  onAction,
  onGuessArchetype,
}: PokerTableProps) {
  const legal = state.legalActions;
  const [betAmount, setBetAmount] = useState<number>(20);
  const [openGuessSeat, setOpenGuessSeat] = useState<number | null>(null);

  useEffect(() => {
    if (legal) {
      setBetAmount(legal.minRaiseTo);
    }
  }, [legal?.minRaiseTo, state.phase, state.actionSeat]);

  const positions = getSeatPositions(state.numPlayers);

  const setPotFraction = (fraction: number) => {
    if (!legal) return;
    const raw = state.currentBet + Math.max(state.bigBlind, Math.round((state.pot * fraction) / 5) * 5);
    setBetAmount(Math.max(legal.minRaiseTo, Math.min(legal.maxBetTo, raw)));
  };

  const renderSeat = (p: PokerPlayerPublic, idx: number) => {
    const pos = positions[idx] ?? { top: '50%', left: '50%' };
    const isAction = state.actionSeat === p.seatIndex;
    const archMeta = p.archetype ? POKER_ARCHETYPES[p.archetype] : null;
    const showBack = !p.isHero && !p.folded && !p.holeCards && state.phase !== 'awaiting_hero_cards';

    return (
      <div
        key={p.seatIndex}
        style={{ top: pos.top, left: pos.left }}
        className="absolute -translate-x-1/2 -translate-y-1/2 z-10 w-36 sm:w-44"
      >
        {/* Table talk bubble */}
        {p.tableTalk && !p.isHero && (
          <div className="mb-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950/95 border border-slate-700/80 shadow-lg text-[11px] text-slate-100 leading-snug animate-bubble-in relative">
            <div className="flex items-start gap-1">
              {p.tableTalkEngine === 'deepseek' ? (
                <Sparkles className="w-3 h-3 text-purple-400 shrink-0 mt-0.5" />
              ) : (
                <MessageSquare className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
              )}
              <span>“{p.tableTalk}”</span>
            </div>
          </div>
        )}

        {/* Hole Cards — larger for Hero */}
        <div className="flex justify-center -space-x-2 mb-1">
          {p.holeCards && p.holeCards.length === 2 ? (
            <>
              <PlayingCard card={p.holeCards[0]} size={p.isHero ? 'md' : 'sm'} fourColor={fourColor} />
              <PlayingCard card={p.holeCards[1]} size={p.isHero ? 'md' : 'sm'} fourColor={fourColor} />
            </>
          ) : showBack ? (
            <>
              <PlayingCard card={null} size="sm" />
              <PlayingCard card={null} size="sm" />
            </>
          ) : null}
        </div>

        {/* Player Badge */}
        <div
          className={`rounded-xl px-2.5 py-2 border backdrop-blur-md transition shadow-xl ${
            p.folded
              ? 'bg-slate-950/65 border-slate-800/70 opacity-55'
              : isAction
              ? 'bg-slate-900/95 border-emerald-400 ring-2 ring-emerald-400/35'
              : p.isHero
              ? 'bg-slate-900/95 border-amber-400/45'
              : 'bg-slate-900/90 border-slate-700/80'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-xs font-semibold text-white truncate">{p.name}</span>
              {p.isDealer && (
                <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center shrink-0">
                  D
                </span>
              )}
            </div>
            <span className="text-[10px] font-mono text-slate-400">{p.positionLabel}</span>
          </div>

          <div className="flex items-center justify-between mt-0.5">
            <span className="text-xs font-mono font-bold text-emerald-300">${p.stack}</span>
            {p.lastActionLabel && (
              <span className="text-[10px] font-mono text-amber-200 truncate max-w-[85px]">
                {p.lastActionLabel}
              </span>
            )}
          </div>

          {/* Archetype or Mystery Guess */}
          {!p.isHero && (
            <div className="mt-1.5 flex items-center justify-between gap-1">
              {archMeta ? (
                <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${archMeta.badgeBg} ${archMeta.badgeText} truncate`}>
                  {archMeta.name}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpenGuessSeat(openGuessSeat === p.seatIndex ? null : p.seatIndex)}
                  className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border border-purple-500/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25 cursor-pointer"
                >
                  <HelpCircle className="w-3 h-3" /> Read?
                </button>
              )}
              {p.hud.handsPlayed > 0 && (
                <span className="text-[9px] font-mono text-slate-400">
                  {p.hud.vpipPct}/{p.hud.pfrPct}
                </span>
              )}
            </div>
          )}

          {/* Current Street Bet chip pill */}
          {p.betThisStreet > 0 && (
            <div className="mt-1 text-center">
              <span className="inline-block text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200">
                Bet ${p.betThisStreet}
              </span>
            </div>
          )}
        </div>

        {/* Mystery Guess Popover */}
        {openGuessSeat === p.seatIndex && p.mysteryHidden && (
          <div className="mt-1.5 rounded-xl bg-slate-950 border border-purple-500/40 p-2 shadow-2xl space-y-1">
            <div className="text-[10px] text-purple-200 font-medium">Guess opponent archetype:</div>
            <div className="flex flex-wrap gap-1">
              {POKER_ARCHETYPE_LIST.map((archId) => (
                <button
                  key={archId}
                  onClick={async () => {
                    await onGuessArchetype(p.seatIndex, archId);
                    setOpenGuessSeat(null);
                  }}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-purple-500/30 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  {POKER_ARCHETYPES[archId].name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Felt Table */}
      <div className="relative h-[430px] sm:h-[480px] w-full flex items-center justify-center overflow-visible">
        <div className="poker-felt w-[94%] sm:w-[88%] h-[74%] rounded-[999px] relative flex flex-col items-center justify-center gap-3 px-4">
          {/* Pot & Street */}
          <div className="text-center space-y-0.5">
            <div className="text-[10px] uppercase tracking-[0.2em] text-emerald-100/75 font-semibold">
              {state.phase === 'showdown'
                ? 'Showdown'
                : state.street
                ? `${state.street} · Hand #${state.handNumber}`
                : `Hand #${state.handNumber}`}
            </div>
            <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-slate-950/60 border border-amber-400/35 text-amber-200 font-mono text-sm font-bold shadow">
              Pot: ${state.pot}
            </div>
          </div>

          {/* Community Cards */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-2">
            {[0, 1, 2, 3, 4].map((slot) => {
              const card = state.communityCards[slot];
              if (card) {
                return <PlayingCard key={card} card={card} size="md" fourColor={fourColor} />;
              }
              return (
                <div
                  key={slot}
                  className="w-12 h-17 rounded-lg border border-dashed border-emerald-200/25 bg-black/15"
                />
              );
            })}
          </div>

          {/* Hero hand hint */}
          {state.heroEquityHint && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-medium">
              <span className="px-2.5 py-0.5 rounded-full bg-slate-950/65 border border-emerald-400/30 text-emerald-200">
                {state.heroEquityHint.handName}
              </span>
              {state.heroEquityHint.draws.map((d) => (
                <span
                  key={d}
                  className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-200"
                >
                  {d}
                </span>
              ))}
              {state.heroEquityHint.boardTexture !== 'preflop' && (
                <span className="px-2 py-0.5 rounded-full bg-slate-950/55 border border-slate-600/40 text-slate-300 capitalize">
                  {state.heroEquityHint.boardTexture} board
                </span>
              )}
            </div>
          )}
        </div>

        {/* Positioned Seats */}
        {state.players.map((p, idx) => renderSeat(p, idx))}
      </div>

      {/* Hero Action Console */}
      {state.actionSeat === 0 && legal && (
        <div className="rounded-2xl border border-slate-700/80 bg-[#121a24] p-4 space-y-3 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-emerald-300 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Your Turn to Act
            </div>
            <div className="flex items-center gap-3 font-mono text-slate-300">
              {legal.callAmount > 0 && (
                <span>
                  Pot Odds: <strong className="text-amber-300">{legal.potOddsPct}%</strong>
                </span>
              )}
              <span>
                SPR: <strong className="text-slate-100">{legal.spr}</strong>
              </span>
              <span>
                To Call: <strong className="text-emerald-300">${legal.callAmount}</strong>
              </span>
            </div>
          </div>

          {(legal.canBet || legal.canRaise) && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="range"
                min={legal.minRaiseTo}
                max={legal.maxBetTo}
                step={Math.max(5, Math.floor(state.smallBlind / 2))}
                value={betAmount}
                onChange={(e) => setBetAmount(Number(e.target.value))}
                className="flex-1 min-w-[140px] accent-emerald-500"
              />
              <input
                type="number"
                min={legal.minRaiseTo}
                max={legal.maxBetTo}
                value={betAmount}
                onChange={(e) => setBetAmount(Number(e.target.value))}
                className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-sm font-mono text-white text-right"
              />
              <div className="flex flex-wrap gap-1">
                {[
                  { label: '1/3', f: 0.33 },
                  { label: '1/2', f: 0.5 },
                  { label: '2/3', f: 0.67 },
                  { label: 'Pot', f: 1 },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => setPotFraction(btn.f)}
                    className="px-2 py-1 rounded-md text-xs font-mono bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    {btn.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setBetAmount(legal.maxBetTo)}
                  className="px-2 py-1 rounded-md text-xs font-mono bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 cursor-pointer"
                >
                  All-In
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              disabled={!legal.canFold || acting}
              onClick={() => onAction('fold')}
              className="py-2.5 px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-35 border border-rose-500/35 text-rose-100 transition cursor-pointer flex flex-col items-center"
            >
              <span className="font-bold text-sm">Fold</span>
              <span className="text-[11px] opacity-80">Give up hand</span>
            </button>
            <button
              type="button"
              disabled={(!legal.canCheck && !legal.canCall) || acting}
              onClick={() => onAction(legal.canCheck ? 'check' : 'call')}
              className="py-2.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-slate-500 text-white transition cursor-pointer flex flex-col items-center"
            >
              <span className="font-bold text-sm">
                {legal.canCheck ? 'Check' : `Call $${legal.callAmount}`}
              </span>
              <span className="text-[11px] text-slate-300">
                {legal.canCheck ? 'Stay in free' : 'Match bet'}
              </span>
            </button>
            <button
              type="button"
              disabled={(!legal.canBet && !legal.canRaise) || acting}
              onClick={() => onAction(legal.canBet ? 'bet' : 'raise', betAmount)}
              className="py-2.5 px-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-35 text-slate-950 transition cursor-pointer flex flex-col items-center"
            >
              <span className="font-bold text-sm">
                {legal.canBet ? `Bet $${betAmount}` : `Raise $${betAmount}`}
              </span>
              <span className="text-[11px] opacity-80">Add chips</span>
            </button>
            <button
              type="button"
              disabled={(!legal.canBet && !legal.canRaise) || acting}
              onClick={() => onAction('all_in', legal.maxBetTo)}
              className="py-2.5 px-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-35 border border-amber-400/50 text-amber-100 transition cursor-pointer flex flex-col items-center"
            >
              <span className="font-bold text-sm">All-In</span>
              <span className="text-[11px] opacity-85">All ${legal.maxBetTo}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
