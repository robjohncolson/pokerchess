import { useEffect, useRef, useState } from 'react';
import { BarChart3, Crown, Home, Radio, Spade } from 'lucide-react';
import type {
  HealthStatus,
  LiveChallenge,
  LiveChessRoomPublic,
  LiveLobbyState,
  LivePokerRoomPublic,
  UserProfile,
} from '../../shared/types';
import { api, getOrCreatePlayerId, getStoredDisplayName } from './api';
import { Hub } from './components/Hub';
import { PokerTrainer } from './components/poker/PokerTrainer';
import { ChessTrainer } from './components/chess/ChessTrainer';
import { InterpersonalLab } from './components/lab/InterpersonalLab';
import { LiveLobby } from './components/live/LiveLobby';
import { playNotifyChime, showBrowserNotification } from './utils/sound';
import { subscribeLobbyUpdates } from './utils/realtime';

export type ActiveTab = 'hub' | 'live' | 'chess' | 'poker' | 'lab';

const LARGE_TEXT_KEY = 'pokerchess_large_text';

export default function App() {
  const [tab, setTab] = useState<ActiveTab>('hub');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [lobby, setLobby] = useState<LiveLobbyState | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [initialJoinCode, setInitialJoinCode] = useState<string | null>(null);
  const [preloadedChess, setPreloadedChess] = useState<LiveChessRoomPublic | null>(null);
  const [preloadedPoker, setPreloadedPoker] = useState<LivePokerRoomPublic | null>(null);
  const [largeText, setLargeText] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LARGE_TEXT_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const playerIdRef = useRef<string>(getOrCreatePlayerId());
  const seenOpenKeysRef = useRef<Set<string>>(new Set());
  const firstPollDoneRef = useRef<boolean>(false);

  useEffect(() => {
    document.documentElement.dataset.largeText = largeText ? 'true' : 'false';
    try {
      localStorage.setItem(LARGE_TEXT_KEY, largeText ? 'true' : 'false');
    } catch {
      // ignore
    }
  }, [largeText]);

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

  // Poll live lobby every 4.5s + instant WebSocket lobby push when available (Railway/local)
  useEffect(() => {
    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await api.getLiveLobby();
        const openKeys = new Set<string>();
        const newAlerts: string[] = [];

        for (const c of next.challenges ?? []) {
          if (c.toPlayerId === playerIdRef.current) {
            const k = `c:${c.id}`;
            openKeys.add(k);
            if (!seenOpenKeysRef.current.has(k)) {
              newAlerts.push(
                `${c.fromName} wants to play ${c.gameType === 'chess' ? 'Chess' : 'Poker'} with you!`
              );
            }
          }
        }
        for (const p of next.onlinePlayers) {
          if (
            p.playerId !== playerIdRef.current &&
            (p.status === 'open_chess' || p.status === 'open_poker')
          ) {
            const k = `p:${p.playerId}:${p.status}`;
            openKeys.add(k);
            if (firstPollDoneRef.current && !seenOpenKeysRef.current.has(k)) {
              newAlerts.push(
                `${p.displayName} is ready to play ${p.status === 'open_chess' ? 'Chess' : 'Poker'}!`
              );
            }
          }
        }
        for (const r of next.openRooms) {
          if (r.status === 'waiting') {
            const k = `r:${r.roomId}`;
            openKeys.add(k);
            if (firstPollDoneRef.current && !seenOpenKeysRef.current.has(k)) {
              newAlerts.push(`${r.hostName} opened a live ${r.gameType} game.`);
            }
          }
        }

        if (newAlerts.length > 0 && (firstPollDoneRef.current || newAlerts[0].includes('wants to play'))) {
          if (soundEnabled) playNotifyChime();
          showBrowserNotification('PokerChess — Friend Ready!', newAlerts[0], () => setTab('live'));
        }

        seenOpenKeysRef.current = openKeys;
        firstPollDoneRef.current = true;
        setLobby(next);
      } catch {
        // ignore transient errors
      }
    };

    poll();
    const unsubscribe = subscribeLobbyUpdates(playerIdRef.current, () => {
      poll();
    });
    const interval = setInterval(poll, 4500);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [soundEnabled]);

  const openJoinRoom = (roomId: string) => {
    setInitialJoinCode(roomId.trim().toUpperCase());
    setTab('live');
  };

  const handleQuickMatched = (
    gameType: 'chess' | 'poker',
    room: LiveChessRoomPublic | LivePokerRoomPublic
  ) => {
    if (gameType === 'chess') {
      setPreloadedChess(room as LiveChessRoomPublic);
      setPreloadedPoker(null);
    } else {
      setPreloadedPoker(room as LivePokerRoomPublic);
      setPreloadedChess(null);
    }
    setTab('live');
  };

  const incomingChallenge: LiveChallenge | null =
    (lobby?.challenges ?? []).find((c) => c.toPlayerId === playerIdRef.current) ?? null;

  const handleAcceptChallenge = async (challenge: LiveChallenge) => {
    try {
      const name = getStoredDisplayName() || 'Friend';
      if (challenge.gameType === 'chess') {
        const room = await api.joinLiveChessRoom(challenge.roomId, {
          playerId: playerIdRef.current,
          displayName: name,
        });
        setPreloadedChess(room);
        setPreloadedPoker(null);
      } else {
        const room = await api.joinLivePokerRoom(challenge.roomId, {
          playerId: playerIdRef.current,
          displayName: name,
        });
        setPreloadedPoker(room);
        setPreloadedChess(null);
      }
      await api.dismissLiveChallenge(challenge.id).catch(() => {});
      setTab('live');
    } catch {
      openJoinRoom(challenge.roomId);
    }
  };

  const handleDismissChallenge = async (id: string) => {
    await api.dismissLiveChallenge(id).catch(() => {});
    setLobby((prev) =>
      prev ? { ...prev, challenges: prev.challenges.filter((c) => c.id !== id) } : prev
    );
  };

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
    icon: typeof Home;
    accent: string;
    badge?: number;
  }[] = [
    { id: 'hub', label: 'Home', icon: Home, accent: 'text-white' },
    { id: 'live', label: 'Play a Friend', icon: Radio, accent: 'text-emerald-400', badge: liveBadgeCount },
    { id: 'chess', label: 'Chess', icon: Crown, accent: 'text-amber-400' },
    { id: 'poker', label: 'Poker', icon: Spade, accent: 'text-emerald-400' },
    { id: 'lab', label: 'Stats', icon: BarChart3, accent: 'text-purple-400' },
  ];

  return (
    <div className="min-h-screen bg-[#0b1017] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0d141d]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            onClick={() => setTab('hub')}
            className="flex items-center gap-2.5 text-left group cursor-pointer shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/25 via-slate-800 to-amber-500/25 border border-slate-700/80 flex items-center justify-center">
              <div className="flex items-center -space-x-1">
                <Crown className="w-4 h-4 text-amber-400" />
                <Spade className="w-4 h-4 text-emerald-400" />
              </div>
            </div>
            <div className="font-bold tracking-tight text-lg text-white leading-none">
              Poker<span className="text-amber-400">Chess</span>
            </div>
          </button>

          <nav className="hidden md:flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-slate-800 text-white shadow-sm border border-slate-600/80'
                      : 'text-slate-300 hover:text-white border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? item.accent : 'text-slate-400'}`} />
                  {item.label}
                  {item.badge && item.badge > 0 ? (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-400 text-slate-950 animate-pulse leading-none">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setLargeText(!largeText)}
            aria-pressed={largeText}
            title="Toggle larger text for easier reading"
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer shrink-0 ${
              largeText
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-900 text-slate-200 border-slate-700 hover:border-slate-500'
            }`}
          >
            {largeText ? 'A+ On' : 'A+ Larger Text'}
          </button>
        </div>

        {/* Mobile Nav */}
        <div className="flex md:hidden border-t border-slate-800/80 overflow-x-auto px-2 py-2 gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  active ? 'bg-slate-800 text-white border border-slate-700' : 'text-slate-300'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? item.accent : ''}`} />
                {item.label}
                {item.badge && item.badge > 0 ? (
                  <span className="px-1.5 rounded-full text-[10px] font-bold bg-emerald-400 text-slate-950">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      {/* Global Incoming Challenge Banner (visible on ANY tab!) */}
      {incomingChallenge && (
        <div className="bg-emerald-500 text-slate-950 border-b-2 border-emerald-300 shadow-xl z-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 font-bold text-base">
              <Radio className="w-5 h-5 shrink-0 animate-pulse" />
              <span>
                {incomingChallenge.fromName} wants to play{' '}
                {incomingChallenge.gameType === 'chess' ? 'Chess' : 'Poker'} with you right now!
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAcceptChallenge(incomingChallenge)}
                className="px-5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-white font-bold text-sm cursor-pointer shadow"
              >
                Accept &amp; Play →
              </button>
              <button
                type="button"
                onClick={() => handleDismissChallenge(incomingChallenge.id)}
                className="px-3 py-2 rounded-xl bg-emerald-600/50 hover:bg-emerald-600 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Not Now
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {tab === 'hub' && (
          <Hub
            health={health}
            profile={profile}
            lobby={lobby}
            onNavigate={setTab}
            onJoinRoom={openJoinRoom}
            onQuickMatched={handleQuickMatched}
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
            preloadedChess={preloadedChess}
            preloadedPoker={preloadedPoker}
            onClearPreloaded={() => {
              setPreloadedChess(null);
              setPreloadedPoker(null);
            }}
            onLobbyChange={setLobby}
          />
        )}
        {tab === 'poker' && (
          <PokerTrainer
            health={health}
            profile={profile}
            lobby={lobby}
            onProfileChange={refreshMeta}
            onOpenLiveLobby={() => setTab('live')}
            onJoinRoom={openJoinRoom}
          />
        )}
        {tab === 'chess' && (
          <ChessTrainer
            health={health}
            profile={profile}
            lobby={lobby}
            onProfileChange={refreshMeta}
            onOpenLiveLobby={() => setTab('live')}
            onJoinRoom={openJoinRoom}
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
