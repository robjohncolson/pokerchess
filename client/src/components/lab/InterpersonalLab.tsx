import { useState } from 'react';
import {
  Activity,
  BrainCircuit,
  CheckCircle2,
  Crown,
  KeyRound,
  RotateCcw,
  Spade,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { CHESS_ARCHETYPES, POKER_ARCHETYPES, type ArchetypeMeta } from '../../../../shared/archetypes';
import type { HealthStatus, UserProfile } from '../../../../shared/types';
import { api } from '../../api';

interface InterpersonalLabProps {
  health: HealthStatus | null;
  profile: UserProfile | null;
  onRefresh: () => void;
}

export function InterpersonalLab({ health, profile, onRefresh }: InterpersonalLabProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; latencyMs?: number } | null>(null);
  const [playbookTab, setPlaybookTab] = useState<'poker' | 'chess'>('poker');

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testDeepSeek();
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleReset = async () => {
    await api.resetProfile();
    onRefresh();
  };

  const p = profile?.poker;
  const c = profile?.chess;
  const prog = profile?.progression;

  const vpipPct = p && p.vpipOpportunities > 0 ? Math.round((p.vpipActions / p.vpipOpportunities) * 100) : 0;
  const pfrPct = p && p.vpipOpportunities > 0 ? Math.round((p.pfrActions / p.vpipOpportunities) * 100) : 0;
  const foldToBetPct = p && p.facedBets > 0 ? Math.round((p.foldsToBet / p.facedBets) * 100) : 0;
  const chessAggPct = c && c.heroMoves > 0 ? Math.round((c.capturesAndChecks / c.heroMoves) * 100) : 0;
  const readAccPct =
    prog && prog.archetypeReadsTotal > 0
      ? Math.round((prog.archetypeReadsCorrect / prog.archetypeReadsTotal) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <BrainCircuit className="w-6 h-6 text-purple-400" />
            Interpersonal Lab &amp; DeepSeek Bridge
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Track your psychological habits across Poker and Chess, test your DeepSeek API connection, and study how to exploit each archetype.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset Stats
        </button>
      </div>

      {/* DeepSeek Connection Card */}
      <section className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-purple-400" />
            <div>
              <h2 className="text-base font-semibold text-white">DeepSeek Live Opponent Setup</h2>
              <p className="text-xs text-slate-400">
                Model: <code className="text-purple-300 font-mono">{health?.deepseekModel ?? 'deepseek-chat'}</code> · Status:{' '}
                <strong className={health?.deepseekConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                  {health?.deepseekConfigured ? 'API Key Loaded' : 'No API Key in .env'}
                </strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={testing}
            onClick={handleTest}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-xs font-semibold transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {testing ? 'Pinging DeepSeek…' : 'Test DeepSeek Connection'}
          </button>
        </div>

        {testResult && (
          <div
            className={`flex items-center gap-2 text-xs rounded-xl px-3.5 py-2.5 border ${
              testResult.ok
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                : 'bg-rose-500/12 border-rose-500/35 text-rose-200'
            }`}
          >
            {testResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
            <span>{testResult.message}</span>
          </div>
        )}

        {!health?.deepseekConfigured && (
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs text-slate-300 space-y-1.5">
            <div className="font-semibold text-amber-300">How to enable DeepSeek live opponents:</div>
            <p>
              Copy <code className="font-mono text-slate-100">.env.example</code> to <code className="font-mono text-slate-100">.env</code> in the project root, set <code className="font-mono text-purple-300">DEEPSEEK_API_KEY=your_key</code>, and restart the backend server. Your key stays strictly local in <code className="font-mono">.env</code> and is never exposed to the browser.
            </p>
          </div>
        )}
      </section>

      {/* Cross-Game Metrics */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <Spade className="w-4 h-4" /> Poker Tendencies
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
              <div className="text-slate-400">Hands Played</div>
              <div className="text-lg font-mono font-bold text-white">{p?.handsPlayed ?? 0}</div>
            </div>
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
              <div className="text-slate-400">Net Chips</div>
              <div className={`text-lg font-mono font-bold ${(p?.netChips ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                {(p?.netChips ?? 0) >= 0 ? '+' : ''}${p?.netChips ?? 0}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
              <div className="text-slate-400">VPIP / PFR</div>
              <div className="text-lg font-mono font-bold text-slate-100">{vpipPct}/{pfrPct}%</div>
            </div>
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
              <div className="text-slate-400">Fold to Bet</div>
              <div className="text-lg font-mono font-bold text-amber-300">{foldToBetPct}%</div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
            <Crown className="w-4 h-4" /> Chess Tendencies
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
              <div className="text-slate-400">Games Finished</div>
              <div className="text-lg font-mono font-bold text-white">{c?.gamesPlayed ?? 0}</div>
            </div>
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
              <div className="text-slate-400">Record (W/L/D)</div>
              <div className="text-lg font-mono font-bold text-slate-100">
                {c?.wins ?? 0}/{c?.losses ?? 0}/{c?.draws ?? 0}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
              <div className="text-slate-400">Initiative Index</div>
              <div className="text-lg font-mono font-bold text-amber-300">{chessAggPct}%</div>
            </div>
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
              <div className="text-slate-400">Intent Scans</div>
              <div className="text-lg font-mono font-bold text-sky-300">{c?.intentHintsUsed ?? 0}</div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-purple-300">
            <Activity className="w-4 h-4" /> Cross-Game Insights
          </div>
          <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3 flex items-center justify-between text-xs">
            <span className="text-slate-400">Archetype Read Accuracy</span>
            <span className="font-mono font-bold text-purple-300">
              {prog?.archetypeReadsTotal ? `${readAccPct}% (${prog.archetypeReadsCorrect}/${prog.archetypeReadsTotal})` : 'No guesses yet'}
            </span>
          </div>
          <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
            {(profile?.crossGameInsights ?? []).map((insight, i) => (
              <li key={i} className="p-2.5 rounded-lg bg-slate-950/50 border border-slate-800/80">
                {insight}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Archetype Playbook */}
      <section className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white">Interpersonal Archetype Playbook</h2>
          <div className="flex gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setPlaybookTab('poker')}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                playbookTab === 'poker'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Poker (5)
            </button>
            <button
              type="button"
              onClick={() => setPlaybookTab('chess')}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                playbookTab === 'chess'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Chess (5)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(Object.values(playbookTab === 'poker' ? POKER_ARCHETYPES : CHESS_ARCHETYPES) as ArchetypeMeta<string>[]).map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-800 bg-slate-900/55 p-4 space-y-3">
              <div>
                <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full border ${a.badgeBg} ${a.badgeText}`}>
                  {a.name}
                </span>
                <span className="text-[11px] text-slate-400 ml-2">{a.alias}</span>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">{a.interpersonalTrait}</p>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Tells to Spot</div>
                <ul className="text-xs text-slate-400 space-y-1 list-disc list-inside">
                  {a.tells.map((t, i) => <li key={i}>{t}</li>)}
                </ul>
              </div>
              <div className="space-y-1 border-t border-slate-800 pt-2">
                <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">How to Exploit</div>
                <ul className="text-xs text-emerald-200/90 space-y-1 list-disc list-inside">
                  {a.howToExploit.map((t, i) => <li key={i}>{t}</li>)}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
