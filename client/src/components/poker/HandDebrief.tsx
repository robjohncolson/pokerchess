import { useState } from 'react';
import { CheckCircle2, Flame, Play, Sparkles, XCircle } from 'lucide-react';
import { POKER_ARCHETYPES, POKER_ARCHETYPE_LIST } from '../../../../shared/archetypes';
import type {
  DebriefReport,
  PokerArchetypeId,
  PokerTableState,
} from '../../../../shared/types';
import { api } from '../../api';

interface HandDebriefProps {
  state: PokerTableState;
  deepseekConfigured: boolean;
  onNewHand: () => Promise<void>;
  onStateChange: (s: PokerTableState) => void;
  onProfileChange: () => void;
}

export function HandDebrief({
  state,
  deepseekConfigured,
  onNewHand,
  onStateChange,
  onProfileChange,
}: HandDebriefProps) {
  const [debrief, setDebrief] = useState<DebriefReport | null>(null);
  const [loadingDebrief, setLoadingDebrief] = useState(false);
  const [guessingSeat, setGuessingSeat] = useState<number | null>(null);

  const sd = state.showdown;
  if (!sd) return null;

  const handleDebrief = async (useDeepSeek: boolean) => {
    setLoadingDebrief(true);
    try {
      const report = await api.getPokerDebrief(state.sessionId, useDeepSeek);
      setDebrief(report);
    } finally {
      setLoadingDebrief(false);
    }
  };

  const handleGuess = async (seatIndex: number, arch: PokerArchetypeId) => {
    setGuessingSeat(seatIndex);
    try {
      const res = await api.guessPokerArchetype(state.sessionId, seatIndex, arch);
      onStateChange(res.state);
      onProfileChange();
    } finally {
      setGuessingSeat(null);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-500/35 bg-[#101922] p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider text-emerald-400 font-semibold">
            Hand #{state.handNumber} Complete
          </div>
          <h3 className="text-xl font-bold text-white mt-0.5">
            {sd.winners.map((w) => `${w.name} won $${w.amountWon}`).join(' · ')}
          </h3>
          <div className="text-xs text-slate-400 mt-1">
            {sd.winners.map((w) => `${w.name}: ${w.description}`).join(' | ')}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`px-3.5 py-2 rounded-xl border font-mono text-sm font-bold ${
              sd.netHeroChange > 0
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : sd.netHeroChange < 0
                ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                : 'bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            {sd.netHeroChange >= 0 ? '+' : ''}${sd.netHeroChange}
          </div>
          <button
            onClick={onNewHand}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Next Hand
          </button>
        </div>
      </div>

      {/* Opponent Reveals & Archetype Check */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {state.players
          .filter((p) => !p.isHero)
          .map((p) => {
            const actualId = sd.revealedArchetypes[p.seatIndex] ?? p.archetype;
            const meta = actualId ? POKER_ARCHETYPES[actualId] : null;
            const tilt = sd.revealedTilt[p.seatIndex] ?? p.tiltLevel ?? 0;

            return (
              <div
                key={p.seatIndex}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium text-sm text-white">{p.name}</div>
                  {tilt >= 40 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/35 text-orange-300">
                      <Flame className="w-3 h-3" /> Tilt {tilt}%
                    </span>
                  )}
                </div>

                {meta && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${meta.badgeBg} ${meta.badgeText}`}>
                      {meta.name}
                    </span>
                    <span className="text-[11px] text-slate-400">{meta.alias}</span>
                    {p.guessCorrect !== undefined && (
                      <span className={`inline-flex items-center gap-1 text-[11px] ${p.guessCorrect ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {p.guessCorrect ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                        {p.guessCorrect ? 'Read nailed!' : 'Missed read'}
                      </span>
                    )}
                  </div>
                )}

                {state.mysteryMode && p.guessCorrect === undefined && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="text-[11px] text-slate-400 w-full">Log your read before next hand:</span>
                    {POKER_ARCHETYPE_LIST.map((archId) => (
                      <button
                        key={archId}
                        disabled={guessingSeat === p.seatIndex}
                        onClick={() => handleGuess(p.seatIndex, archId)}
                        className="text-[11px] px-2 py-0.5 rounded-md border border-slate-700 bg-slate-800 hover:border-purple-400 text-slate-200 cursor-pointer"
                      >
                        {POKER_ARCHETYPES[archId].name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="text-[11px] text-slate-400 font-mono flex gap-3 pt-1">
                  <span>VPIP {p.hud.vpipPct}%</span>
                  <span>PFR {p.hud.pfrPct}%</span>
                  <span>AF {p.hud.aggressionFactor}</span>
                  <span>Fold {p.hud.foldToBetPct}%</span>
                </div>
              </div>
            );
          })}
      </div>

      {/* Interpersonal Debrief */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-400" />
            Interpersonal Hand Debrief
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={loadingDebrief}
              onClick={() => handleDebrief(false)}
              className="text-xs px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              Quick Debrief
            </button>
            <button
              disabled={loadingDebrief || !deepseekConfigured}
              onClick={() => handleDebrief(true)}
              className="text-xs px-3 py-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 disabled:opacity-45 text-purple-200 cursor-pointer"
              title={deepseekConfigured ? 'Generate deep psychological analysis via DeepSeek' : 'Add DEEPSEEK_API_KEY in .env'}
            >
              {loadingDebrief ? 'Analyzing…' : 'DeepSeek Debrief'}
            </button>
          </div>
        </div>

        {debrief ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 space-y-1">
              <div className="text-slate-400 uppercase tracking-wider text-[10px]">What Your Line Signaled</div>
              <p className="text-slate-200 leading-relaxed">{debrief.whatYourLineSignaled}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 space-y-1">
              <div className="text-slate-400 uppercase tracking-wider text-[10px]">Opponent Read</div>
              <p className="text-slate-200 leading-relaxed">{debrief.opponentRead}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 space-y-1">
              <div className="text-slate-400 uppercase tracking-wider text-[10px]">Exploitative Adjustment</div>
              <p className="text-emerald-200 leading-relaxed">{debrief.exploitativeAdjustment}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 space-y-1">
              <div className="text-slate-400 uppercase tracking-wider text-[10px]">
                Key Takeaway ({debrief.source === 'deepseek' ? 'DeepSeek' : 'Algorithm'})
              </div>
              <p className="text-amber-200 leading-relaxed">{debrief.keyTakeaway}</p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            Click Quick Debrief (or DeepSeek Debrief) to break down how your betting line communicated strength and how to exploit this opponent next hand.
          </p>
        )}
      </div>
    </div>
  );
}
