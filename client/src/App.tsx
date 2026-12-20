import { useEffect, useRef, useState } from 'react';
import { BrainCircuit, Crown, LayoutGrid, Radio, Spade, Sparkles } from 'lucide-react';
import type { HealthStatus, LiveLobbyState, UserProfile } from '../../shared/types';
import { api, getOrCreatePlayerId } from './api';
import { Hub } from './components/Hub';
import { PokerTrainer } from './components/poker/PokerTrainer';
import { ChessTrainer } from './components/chess/ChessTrainer';
import { InterpersonalLab } from './components/lab/InterpersonalLab';
import { LiveLobby } from './components/live/LiveLobby';
import { playNotifyChime, showBrowserNotification } from './utils/sound';

export type ActiveTab = 'hub' | 'live' | 'poker' | 'chess' | 'lab';

export default function App() {
  const [tab, setTab] = useState<ActiveTab>('hub');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [lobby, setLobby] = useState<LiveLobbyState | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [initialJoinCode, setInitialJoinCode] = useState<string | null>(null);

  const playerIdRef = useRef<string>(getOrCreatePlayerId());
  const seenOpenKeysRef = useRef<Set<string>>(new Set());
  const firstPollDoneRef = useRef<boolean>(false);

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

    // Support direct ?join=CODE and ?tab=live deep links
    const params = new URLSearchParams(window.location.search);
    const join = params.get('join');
    const requestedTab = params.get('tab');
    if (join) {
      setInitialJoinCode(join.trim().toUpperCase());
      setTab('live');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (requestedTab === 'live') {
      setTab('live');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Poll live lobby every 4s for presence & notifications
  useEffect(() => {
    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await api.getLiveLobby();
        const openKeys = new Set<string>();
        const newAlerts: string[] = [];

        for (const p of next.onlinePlayers) {
          if (
            p.playerId !== playerIdRef.current &&
            (p.status === 'open_chess' || p.status === 'open_poker')
          ) {
            const k = `p:${p.playerId}:${p.status}`;
            openKeys.add(k);
            if (firstPollDoneRef.current && !seenOpenKeysRef.current.has(k)) {
              newAlerts.push(
                `${p.displayName} is open for ${p.status === 'open_chess' ? 'Chess' : 'Poker'}!`
              );
            }
          }
        }
        for (const r of next.openRooms) {
          if (r.status === 'waiting') {
            const k = `r:${r.roomId}`;
            openKeys.add(k);
            if (firstPollDoneRef.current && !seenOpenKeysRef.current.has(k)) {
              newAlerts.push(`${r.hostName} opened a live ${r.gameType} room (${r.roomId}).`);
            }
          }
        }

        if (firstPollDoneRef.current && newAlerts.length > 0) {
          if (soundEnabled) playNotifyChime();
          showBrowserNotification('PokerChess Live Player', newAlerts[0], () => setTab('live'));
        }

        seenOpenKeysRef.current = openKeys;
        firstPollDoneRef.current = true;
        setLobby(next);
      } catch {
        // ignore transient errors
      }
    };

    poll();
    const interval = setInterval(poll, 4500);
    return () => clearInterval(interval);
  }, [soundEnabled]);

  const liveBadgeCount = lobby
    ? lobby.onlinePlayers.filter(
        (p) =>
          p.playerId !== playerIdRef.current &&
          (p.status === 'open_chess' || p.status === 'open_poker')
      ).length + lobby.openRooms.filter((r) => r.status === 'waiting').length
    : 0;

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof LayoutGrid;
    accent: string;
    badge?: number;
  }[] = [
    { id: 'hub', label: 'Hub', icon: LayoutGrid, accent: 'text-slate-100' },
    { id: 'live', label: 'Live Match', icon: Radio, accent: 'text-rose-400', badge: liveBadgeCount },
    { id: 'poker', label: 'Poker AI', icon: Spade, accent: 'text-emerald-400' },
    { id: 'chess', label: 'Chess AI', icon: Crown, accent: 'text-amber-400' },
    { id: 'lab', label: 'Lab', icon: BrainCircuit, accent: 'text-purple-400' },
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
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
                    active
                      ? 'bg-slate-800 text-white shadow-sm border border-slate-700/70'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? item.accent : ''}`} />
                  {item.label}
                  {item.badge && item.badge > 0 ? (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500 text-slate-950 animate-pulse">
                      {item.badge}
                    </span>
                  ) : null}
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
                {item.badge && item.badge > 0 ? (
                  <span className="px-1.5 rounded-full text-[10px] font-bold bg-emerald-500 text-slate-950">
                    {item.badge}
                  </span>
                ) : null}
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
            liveCount={liveBadgeCount}
            onNavigate={setTab}
          />
        )}
        {tab === 'live' && (
          <LiveLobby
            lobby={lobby}
            health={health}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled(!soundEnabled)}
            initialJoinCode={initialJoinCode}
            onClearJoinCode={() => setInitialJoinCode(null)}
            onLobbyChange={setLobby}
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
