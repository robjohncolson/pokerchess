import { useEffect, useState } from 'react';
import { BrainCircuit, Crown, LayoutGrid, Spade, Sparkles } from 'lucide-react';
import type { HealthStatus, UserProfile } from '../../shared/types';
import { api } from './api';
import { Hub } from './components/Hub';
import { PokerTrainer } from './components/poker/PokerTrainer';
import { ChessTrainer } from './components/chess/ChessTrainer';
import { InterpersonalLab } from './components/lab/InterpersonalLab';

export type ActiveTab = 'hub' | 'poker' | 'chess' | 'lab';

export default function App() {
  const [tab, setTab] = useState<ActiveTab>('hub');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const refreshMeta = async () => {
    try {
      const [h, p] = await Promise.all([api.getHealth(), api.getProfile()]);
      setHealth(h);
      setProfile(p);
    } catch {
      // backend might be booting
    }
  };

  useEffect(() => {
    refreshMeta();
  }, []);

  const navItems: { id: ActiveTab; label: string; icon: typeof LayoutGrid; accent: string }[] = [
    { id: 'hub', label: 'Hub', icon: LayoutGrid, accent: 'text-slate-100' },
    { id: 'poker', label: 'Poker Companion', icon: Spade, accent: 'text-emerald-400' },
    { id: 'chess', label: 'Chess Trainer', icon: Crown, accent: 'text-amber-400' },
    { id: 'lab', label: 'Interpersonal Lab', icon: BrainCircuit, accent: 'text-purple-400' },
  ];

  const algoUnlocked = profile?.progression.deepseekRecommendedUnlocked ?? false;

  return (
    <div className="min-h-screen bg-[#0b1017] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0d141d]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            onClick={() => setTab('hub')}
            className="flex items-center gap-2.5 text-left group cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/25 via-slate-800 to-amber-500/25 border border-slate-700/80 flex items-center justify-center shadow-inner">
              <div className="flex items-center -space-x-1">
                <Spade className="w-4 h-4 text-emerald-400" />
                <Crown className="w-4 h-4 text-amber-400" />
              </div>
            </div>
            <div>
              <div className="font-semibold tracking-tight text-slate-100 leading-none">
                Poker<span className="text-amber-400">Chess</span>
              </div>
              <div className="text-[11px] text-slate-400 tracking-wide mt-0.5">
                Interpersonal Trainer
              </div>
            </div>
          </button>

          <nav className="hidden md:flex items-center gap-1 bg-slate-900/70 p-1 rounded-xl border border-slate-800">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
                    active
                      ? 'bg-slate-800 text-white shadow-sm border border-slate-700/70'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? item.accent : ''}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('lab')}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-slate-700/70 bg-slate-900/70 hover:bg-slate-800/80 transition cursor-pointer"
              title="View algorithmic training progress and DeepSeek status"
            >
              <Sparkles className={`w-3.5 h-3.5 ${algoUnlocked ? 'text-purple-400' : 'text-slate-400'}`} />
              <span className="text-slate-300 font-mono">
                {profile
                  ? `${profile.progression.pokerHandsAlgorithm}/${profile.progression.pokerTargetHands}h · ${profile.progression.chessGamesAlgorithm}/${profile.progression.chessTargetGames}g`
                  : '…'}
              </span>
            </button>

            <button
              onClick={() => setTab('lab')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition cursor-pointer ${
                health?.deepseekConfigured
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  health?.deepseekConfigured ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              {health?.deepseekConfigured ? 'DeepSeek Ready' : 'Algorithm Mode'}
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        <div className="flex md:hidden border-t border-slate-800/70 overflow-x-auto px-2 py-1.5 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                  active ? 'bg-slate-800 text-white' : 'text-slate-400'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? item.accent : ''}`} />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {tab === 'hub' && (
          <Hub
            health={health}
            profile={profile}
            onNavigate={setTab}
          />
        )}
        {tab === 'poker' && (
          <PokerTrainer
            health={health}
            profile={profile}
            onProfileChange={refreshMeta}
          />
        )}
        {tab === 'chess' && (
          <ChessTrainer
            health={health}
            profile={profile}
            onProfileChange={refreshMeta}
          />
        )}
        {tab === 'lab' && (
          <InterpersonalLab
            health={health}
            profile={profile}
            onRefresh={refreshMeta}
          />
        )}
      </main>
    </div>
  );
}
