import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Lock,
  Radio,
  Settings2,
  Spade,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  HealthStatus,
  LiveChessRoomPublic,
  LiveLobbyState,
  LivePlayerStatus,
  LivePokerRoomPublic,
  OpenRoomListing,
} from '../../../../shared/types';
import {
  api,
  getOrCreatePlayerId,
  getStoredDisplayName,
  setStoredDisplayName,
} from '../../api';
import {
  playNotifyChime,
  requestBrowserNotificationPermission,
} from '../../utils/sound';
import { LiveChessMatch } from './LiveChessMatch';
import { LivePokerMatch } from './LivePokerMatch';

interface LiveLobbyProps {
  lobby: LiveLobbyState | null;
  health: HealthStatus | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  initialJoinCode: string | null;
  onClearJoinCode: () => void;
  preloadedChess?: LiveChessRoomPublic | null;
  preloadedPoker?: LivePokerRoomPublic | null;
  onClearPreloaded?: () => void;
  onLobbyChange: (l: LiveLobbyState) => void;
}

interface InviteMeta {
  roomId: string;
  gameType: 'chess' | 'poker';
  hostName: string;
  hasPasscode: boolean;
  status: string;
  isNamedTable?: boolean;
  seatedPlayers?: string[];
  isFull?: boolean;
}

export function LiveLobby({
  lobby,
  health,
  soundEnabled,
  onToggleSound,
  initialJoinCode,
  onClearJoinCode,
  preloadedChess,
  preloadedPoker,
  onClearPreloaded,
  onLobbyChange,
}: LiveLobbyProps) {
  const [playerId] = useState<string>(() => getOrCreatePlayerId());
  const [displayName, setDisplayName] = useState<string>(() => getStoredDisplayName());
  const [myStatus, setMyStatus] = useState<LivePlayerStatus>('browsing');
  const [statusNote, setStatusNote] = useState<string>('');
  const [activeChess, setActiveChess] = useState<LiveChessRoomPublic | null>(preloadedChess ?? null);
  const [activePoker, setActivePoker] = useState<LivePokerRoomPublic | null>(preloadedPoker ?? null);

  useEffect(() => {
    if (preloadedChess) {
      setActiveChess(preloadedChess);
      setActivePoker(null);
      onClearPreloaded?.();
    } else if (preloadedPoker) {
      setActivePoker(preloadedPoker);
      setActiveChess(null);
      onClearPreloaded?.();
    }
  }, [preloadedChess, preloadedPoker]);

  // Dedicated Invite Join Wizard state
  const [inviteMeta, setInviteMeta] = useState<InviteMeta | null>(null);
  const [invitePasscode, setInvitePasscode] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);

  // Collapsible advanced drawers (closed by default)
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showAlertsDrawer, setShowAlertsDrawer] = useState(false);

  // Room options
  const [chessColor, setChessColor] = useState<'w' | 'b' | 'random'>('random');
  const [chessPasscode, setChessPasscode] = useState('');
  const [pokerMax, setPokerMax] = useState(4);
  const [pokerPasscode, setPokerPasscode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Phone alerts config
  const [ntfyTopic, setNtfyTopic] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [notifyMsg, setNotifyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  // Load invite metadata into clean full-screen Join Wizard when ?join=CODE is opened
  useEffect(() => {
    if (!initialJoinCode) return;
    const code = initialJoinCode.trim().toUpperCase();
    onClearJoinCode();
    setInviteLoading(true);
    setError(null);
    api
      .getLiveRoomMeta(code)
      .then((meta) => {
        setInviteMeta(meta);
        setInvitePasscode('');
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : `Could not find room ${code}.`);
      })
      .finally(() => setInviteLoading(false));
  }, [initialJoinCode]);

  // Send presence heartbeat
  useEffect(() => {
    let active = true;
    const beat = async () => {
      try {
        const next = await api.sendLiveHeartbeat({
          playerId,
          displayName: displayName.trim() || 'Guest',
          status: activeChess || activePoker ? 'in_game' : myStatus,
          note: statusNote.trim() || undefined,
        });
        if (active) onLobbyChange(next);
      } catch {
        // ignore
      }
    };
    beat();
    const timer = setInterval(beat, 20_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [playerId, displayName, myStatus, statusNote, Boolean(activeChess), Boolean(activePoker)]);

  const saveName = (val: string) => {
    setDisplayName(val);
    setStoredDisplayName(val);
  };

  const handleStatusChange = async (nextStatus: LivePlayerStatus) => {
    setMyStatus(nextStatus);
    try {
      const updated = await api.sendLiveHeartbeat({
        playerId,
        displayName: displayName.trim() || 'Guest',
        status: nextStatus,
        note: statusNote.trim() || undefined,
      });
      onLobbyChange(updated);
    } catch {
      // ignore
    }
  };

  const handleCreateChess = async () => {
    setBusy(true);
    setError(null);
    try {
      const room = await api.createLiveChessRoom({
        playerId,
        displayName: displayName.trim() || 'Host',
        hostColor: chessColor,
        passcode: chessPasscode.trim() || undefined,
      });
      setActiveChess(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Chess game.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePoker = async () => {
    setBusy(true);
    setError(null);
    try {
      const room = await api.createLivePokerRoom({
        playerId,
        displayName: displayName.trim() || 'Host',
        maxPlayers: pokerMax,
        passcode: pokerPasscode.trim() || undefined,
      });
      setActivePoker(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Poker table.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickMatch = async (gameType: 'chess' | 'poker') => {
    const cleanName = displayName.trim() || 'Player';
    saveName(cleanName);
    setBusy(true);
    setError(null);
    try {
      const res = await api.quickMatchLive({ playerId, displayName: cleanName, gameType });
      if (res.gameType === 'chess') {
        setActiveChess(res.room as LiveChessRoomPublic);
      } else {
        setActivePoker(res.room as LivePokerRoomPublic);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quick match failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenFamilyTable = async (slug: 'FAMILY-CHESS' | 'FAMILY-POKER') => {
    const cleanName = displayName.trim() || 'Player';
    saveName(cleanName);
    const gameType = slug === 'FAMILY-CHESS' ? 'chess' : 'poker';
    setBusy(true);
    setError(null);
    try {
      const res = await api.openNamedRoom({ slug, gameType, playerId, displayName: cleanName });
      if (res.gameType === 'chess') {
        setActiveChess(res.room as LiveChessRoomPublic);
      } else {
        setActivePoker(res.room as LivePokerRoomPublic);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open family table.');
    } finally {
      setBusy(false);
    }
  };

  const handleChallengePlayer = async (toPlayerId: string, gameType: 'chess' | 'poker') => {
    const cleanName = displayName.trim() || 'Friend';
    saveName(cleanName);
    setBusy(true);
    setError(null);
    try {
      const res = await api.sendLiveChallenge({
        fromPlayerId: playerId,
        fromName: cleanName,
        toPlayerId,
        gameType,
      });
      if (res.gameType === 'chess') {
        setActiveChess(res.room as LiveChessRoomPublic);
      } else {
        setActivePoker(res.room as LivePokerRoomPublic);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send challenge.');
    } finally {
      setBusy(false);
    }
  };

  const performJoin = async (
    roomId: string,
    gameType: 'chess' | 'poker',
    passcode: string,
    isNamedTable?: boolean,
    overrideName?: string
  ) => {
    const cleanName = (overrideName ?? displayName).trim() || 'Friend';
    saveName(cleanName);
    setBusy(true);
    setError(null);
    try {
      if (isNamedTable) {
        const res = await api.openNamedRoom({
          slug: roomId,
          gameType,
          playerId,
          displayName: cleanName,
        });
        if (res.gameType === 'chess') {
          setActiveChess(res.room as LiveChessRoomPublic);
        } else {
          setActivePoker(res.room as LivePokerRoomPublic);
        }
      } else if (gameType === 'chess') {
        const room = await api.joinLiveChessRoom(roomId, {
          playerId,
          displayName: cleanName,
          passcode: passcode || undefined,
        });
        setActiveChess(room);
      } else {
        const room = await api.joinLivePokerRoom(roomId, {
          playerId,
          displayName: cleanName,
          passcode: passcode || undefined,
        });
        setActivePoker(room);
      }
      setInviteMeta(null);
      setInvitePasscode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join game.');
    } finally {
      setBusy(false);
    }
  };

  const handleLookupCode = async (codeRaw: string) => {
    const code = codeRaw.trim().toUpperCase();
    if (!code) return;
    setBusy(true);
    setError(null);
    try {
      const meta = await api.getLiveRoomMeta(code);
      setInviteMeta(meta);
      setInvitePasscode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not find room ${code}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinListing = (r: OpenRoomListing) => {
    if (
      r.status === 'active' ||
      r.playerCount >= r.maxPlayers ||
      r.hasPasscode ||
      !displayName.trim()
    ) {
      handleLookupCode(r.roomId);
      return;
    }
    performJoin(r.roomId, r.gameType, '');
  };

  const copyRoomLink = async (roomId: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?join=${roomId}`);
      setCopiedId(roomId);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleEnableBrowserNotifs = async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted' && soundEnabled) playNotifyChime();
  };

  const handleSaveNotify = async () => {
    setNotifyMsg(null);
    try {
      await api.saveLiveNotifyConfig({
        ntfyTopic: ntfyTopic.trim() || undefined,
        webhookUrl: webhookUrl.trim() || undefined,
      });
      setNotifyMsg({ ok: true, text: 'Phone alert settings saved!' });
      const latest = await api.getLiveLobby();
      onLobbyChange(latest);
    } catch (err) {
      setNotifyMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to save.' });
    }
  };

  const handleTestNotify = async () => {
    setNotifyMsg(null);
    try {
      const res = await api.testLiveNotify();
      setNotifyMsg({
        ok: res.ok,
        text: res.ok ? `Test ping sent via ${res.sentTo.join(', ')}!` : res.error || 'Send failed.',
      });
    } catch (err) {
      setNotifyMsg({ ok: false, text: err instanceof Error ? err.message : 'Test failed.' });
    }
  };

  // Active Match Views
  if (activeChess) {
    return (
      <LiveChessMatch
        roomId={activeChess.roomId}
        playerId={playerId}
        displayName={displayName.trim() || 'Player'}
        initialRoom={activeChess}
        soundEnabled={soundEnabled}
        deepseekConfigured={health?.deepseekConfigured ?? false}
        onExit={() => setActiveChess(null)}
      />
    );
  }

  if (activePoker) {
    return (
      <LivePokerMatch
        roomId={activePoker.roomId}
        playerId={playerId}
        displayName={displayName.trim() || 'Player'}
        initialRoom={activePoker}
        soundEnabled={soundEnabled}
        onExit={() => setActivePoker(null)}
      />
    );
  }

  // Dedicated Distraction-Free Invite Join Wizard
  if (inviteLoading) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center text-lg text-slate-300">
        Finding your game invite…
      </div>
    );
  }

  if (inviteMeta) {
    const isChess = inviteMeta.gameType === 'chess';
    return (
      <div className="max-w-lg mx-auto py-6">
        <div className="rounded-3xl border-2 border-emerald-400/50 bg-[#121923] p-8 space-y-6 shadow-2xl text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
            {isChess ? (
              <Crown className="w-9 h-9 text-amber-300" />
            ) : (
              <Spade className="w-9 h-9 text-emerald-300" />
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-sm font-semibold uppercase tracking-wider text-emerald-300">
              {inviteMeta.isFull ? 'Resume Game' : 'You’re Invited!'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white leading-snug">
              {inviteMeta.hostName} invited you to play {isChess ? 'Chess' : 'Poker'}
            </h1>
            <p className="text-sm text-slate-400">
              {inviteMeta.isFull
                ? 'This game is already in progress. Tap your name below (or type your exact name) to resume playing on this device.'
                : 'Enter your name below and tap Join Game to start right away.'}
            </p>
          </div>

          {inviteMeta.seatedPlayers && inviteMeta.seatedPlayers.length > 0 && (
            <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 space-y-2.5 text-left">
              <div className="text-xs font-semibold uppercase tracking-wide text-emerald-200">
                Already playing? Tap your name to resume on this device:
              </div>
              <div className="flex flex-col gap-2">
                {inviteMeta.seatedPlayers.map((name) => (
                  <button
                    key={name}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      performJoin(
                        inviteMeta.roomId,
                        inviteMeta.gameType,
                        invitePasscode,
                        inviteMeta.isNamedTable,
                        name
                      )
                    }
                    className={`w-full py-3.5 px-4 rounded-xl font-bold text-base flex items-center justify-between transition cursor-pointer shadow ${
                      isChess
                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                    }`}
                  >
                    <span>Resume as {name}</span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                ))}
              </div>
              {inviteMeta.hasPasscode && !invitePasscode.trim() && (
                <p className="text-[11px] text-amber-200">
                  Enter the room passcode below before tapping your name.
                </p>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              performJoin(
                inviteMeta.roomId,
                inviteMeta.gameType,
                invitePasscode,
                inviteMeta.isNamedTable
              );
            }}
            className="space-y-4 text-left"
          >
            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                {inviteMeta.seatedPlayers && inviteMeta.seatedPlayers.length > 0
                  ? 'Or enter your name'
                  : 'Your Name'}
              </label>
              <input
                type="text"
                autoFocus
                value={displayName}
                onChange={(e) => saveName(e.target.value)}
                placeholder="e.g. Dad"
                className="w-full px-4 py-3.5 rounded-xl bg-slate-950 border-2 border-slate-700 focus:border-emerald-400 focus:outline-none text-lg text-white"
              />
            </div>

            {inviteMeta.hasPasscode && (
              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-amber-300" /> Passcode
                </label>
                <input
                  type="text"
                  value={invitePasscode}
                  onChange={(e) => setInvitePasscode(e.target.value)}
                  placeholder="Enter the passcode your friend gave you"
                  className="w-full px-4 py-3 rounded-xl bg-slate-950 border-2 border-slate-700 focus:border-amber-400 focus:outline-none text-base text-white"
                />
              </div>
            )}

            {error && (
              <div className="text-sm text-rose-200 bg-rose-500/15 border border-rose-500/40 rounded-xl px-4 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-bold text-lg flex items-center justify-center gap-2 transition cursor-pointer shadow-lg"
            >
              {busy ? 'Joining…' : inviteMeta.isFull ? 'Resume Game' : 'Join Game'}{' '}
              <ArrowRight className="w-5 h-5" />
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setInviteMeta(null);
              setError(null);
            }}
            className="text-sm text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            Cancel &amp; go to lobby
          </button>
        </div>
      </div>
    );
  }

  const onlinePlayers = lobby?.onlinePlayers ?? [];
  const openRooms = lobby?.openRooms ?? [];

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <h1 className="text-3xl font-bold text-white flex items-center gap-2.5">
          <Radio className="w-7 h-7 text-emerald-400" />
          Play a Friend Live
        </h1>
        <p className="text-base text-slate-300">
          Join an open game below, or start a new room and text the link to a friend.
        </p>
      </div>

      {/* Step 1: Your Name & Ready Status */}
      <section className="rounded-2xl border border-slate-700 bg-[#121923] p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[240px_1fr] gap-4 items-end">
          <div>
            <label className="block text-sm font-semibold text-slate-200 mb-1.5">
              1. Your Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => saveName(e.target.value)}
              placeholder="e.g. Robert or Dad"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-600 text-base text-white focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleStatusChange(myStatus === 'open_chess' ? 'browsing' : 'open_chess')}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                myStatus === 'open_chess'
                  ? 'bg-amber-400 border-amber-300 text-slate-950'
                  : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-amber-400/60'
              }`}
            >
              {myStatus === 'open_chess' ? '✓ Ready for Chess' : 'I’m Ready for Chess'}
            </button>
            <button
              type="button"
              onClick={() => handleStatusChange(myStatus === 'open_poker' ? 'browsing' : 'open_poker')}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                myStatus === 'open_poker'
                  ? 'bg-emerald-400 border-emerald-300 text-slate-950'
                  : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-emerald-400/60'
              }`}
            >
              {myStatus === 'open_poker' ? '✓ Ready for Poker' : 'I’m Ready for Poker'}
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="text-sm text-rose-200 bg-rose-500/15 border border-rose-500/40 rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {/* Open Games to Join Right Now */}
      {openRooms.length > 0 && (
        <section className="rounded-2xl border-2 border-emerald-500/40 bg-[#121923] p-5 space-y-3">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-400" />
            Games Open Right Now ({openRooms.length})
          </h2>
          <div className="space-y-2.5">
            {openRooms.map((r) => (
              <div
                key={r.roomId}
                className="rounded-xl border border-slate-700 bg-slate-900/80 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center shrink-0">
                    {r.gameType === 'chess' ? (
                      <Crown className="w-5 h-5 text-amber-300" />
                    ) : (
                      <Spade className="w-5 h-5 text-emerald-300" />
                    )}
                  </div>
                  <div>
                    <div className="text-base font-bold text-white flex items-center gap-2">
                      {r.hostName}’s {r.gameType === 'chess' ? 'Chess Game' : 'Poker Table'}
                      {r.hasPasscode && <Lock className="w-4 h-4 text-amber-300" />}
                    </div>
                    <div className="text-xs text-slate-400 font-mono">
                      Room {r.roomId} · {r.playerCount}/{r.maxPlayers} players
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyRoomLink(r.roomId)}
                    className="px-3 py-2 rounded-xl border border-slate-600 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedId === r.roomId ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    {copiedId === r.roomId ? 'Copied' : 'Copy Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJoinListing(r)}
                    className="px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    Join <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Step 2: 1-Tap Auto-Match */}
      <section className="space-y-2.5">
        <div className="text-sm font-semibold text-slate-200">
          2. One-Tap Matchmaking (Joins Anyone Waiting, or Opens a Table)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleQuickMatch('chess')}
            className="p-6 rounded-2xl border-2 border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-left transition cursor-pointer flex items-center justify-between gap-3 shadow-lg"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-amber-500/25 flex items-center justify-center shrink-0">
                <Crown className="w-7 h-7 text-amber-300" />
              </div>
              <div>
                <div className="text-lg font-bold text-white">Quick Match Chess</div>
                <div className="text-xs text-amber-100/85">Pairs automatically · Zero codes</div>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-amber-300 shrink-0" />
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleQuickMatch('poker')}
            className="p-6 rounded-2xl border-2 border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/25 text-left transition cursor-pointer flex items-center justify-between gap-3 shadow-lg"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/25 flex items-center justify-center shrink-0">
                <Spade className="w-7 h-7 text-emerald-300" />
              </div>
              <div>
                <div className="text-lg font-bold text-white">Quick Match Poker</div>
                <div className="text-xs text-emerald-100/85">Pairs automatically · Rules visible</div>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-emerald-300 shrink-0" />
          </button>
        </div>
      </section>

      {/* Permanent Family Table Bookmarks */}
      <section className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-5 space-y-3">
        <div className="text-sm font-bold text-emerald-200 flex items-center gap-2">
          <Bookmark className="w-4 h-4 text-emerald-400" />
          Permanent Family Tables (One Bookmark Forever)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              { slug: 'FAMILY-CHESS' as const, label: 'Family Chess Board', color: 'border-amber-400/40 text-amber-200' },
              { slug: 'FAMILY-POKER' as const, label: 'Family Poker Table', color: 'border-emerald-400/40 text-emerald-200' },
            ]
          ).map((t) => (
            <div
              key={t.slug}
              className="rounded-xl border border-slate-700 bg-slate-900/75 p-3.5 flex items-center justify-between gap-2"
            >
              <span className={`text-sm font-bold ${t.color}`}>{t.label}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyRoomLink(t.slug)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-600 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 cursor-pointer"
                  title="Copy permanent link"
                >
                  {copiedId === t.slug ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === t.slug ? 'Copied' : 'Link'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleOpenFamilyTable(t.slug)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Sit Down
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Online Players with 1-Tap Direct Challenge */}
      {onlinePlayers.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
          <div className="text-sm font-bold text-white">
            Online Now ({onlinePlayers.length}) — Tap to Challenge Directly
          </div>
          <div className="space-y-2">
            {onlinePlayers.map((p) => {
              const isMe = p.playerId === playerId;
              return (
                <div
                  key={p.playerId}
                  className="rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        p.status === 'open_chess'
                          ? 'bg-amber-400'
                          : p.status === 'open_poker'
                          ? 'bg-emerald-400'
                          : p.status === 'in_game'
                          ? 'bg-purple-400'
                          : 'bg-slate-500'
                      }`}
                    />
                    <span className="text-sm font-bold text-white">
                      {p.displayName} {isMe ? <span className="text-slate-400 font-normal">(you)</span> : null}
                    </span>
                    {p.status !== 'browsing' && (
                      <span className="text-xs text-slate-300">
                        · {p.status === 'open_chess' ? 'Open for Chess' : p.status === 'open_poker' ? 'Open for Poker' : 'In Game'}
                      </span>
                    )}
                  </div>
                  {!isMe && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleChallengePlayer(p.playerId, 'chess')}
                        className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer"
                      >
                        Challenge Chess
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleChallengePlayer(p.playerId, 'poker')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs cursor-pointer"
                      >
                        Challenge Poker
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Collapsible More Room Options (Closed by Default) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0f1620]">
        <button
          type="button"
          onClick={() => setShowMoreOptions(!showMoreOptions)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-slate-400" />
            More Room Options (Passcode, Colors, Join by Code)
          </span>
          {showMoreOptions ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showMoreOptions && (
          <div className="px-5 pb-5 pt-3 border-t border-slate-800 space-y-5 text-sm">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-900/50 border border-slate-800">
                <div className="font-semibold text-amber-300">Chess Room Settings</div>
                <div className="flex gap-2">
                  {(['w', 'b', 'random'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setChessColor(c)}
                      className={`px-3 py-1 rounded-lg text-xs border cursor-pointer ${
                        chessColor === c
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                          : 'bg-slate-950 border-slate-700 text-slate-400'
                      }`}
                    >
                      {c === 'w' ? 'White' : c === 'b' ? 'Black' : 'Random'}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={chessPasscode}
                  onChange={(e) => setChessPasscode(e.target.value)}
                  placeholder="Optional passcode"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreateChess}
                  className="w-full py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-semibold text-xs cursor-pointer"
                >
                  Create Custom Chess Room
                </button>
              </div>

              <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-900/50 border border-slate-800">
                <div className="font-semibold text-emerald-300">Poker Table Settings</div>
                <div className="flex flex-wrap gap-1.5">
                  {[2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPokerMax(n)}
                      className={`px-2.5 py-1 rounded-lg text-xs border cursor-pointer ${
                        pokerMax === n
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold'
                          : 'bg-slate-950 border-slate-700 text-slate-400'
                      }`}
                    >
                      {n} Seats
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={pokerPasscode}
                  onChange={(e) => setPokerPasscode(e.target.value)}
                  placeholder="Optional passcode"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreatePoker}
                  className="w-full py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 font-semibold text-xs cursor-pointer"
                >
                  Create Custom Poker Table
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleLookupCode(joinCode);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Join by 6-letter room code"
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white cursor-pointer"
                >
                  Find Room
                </button>
              </form>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Optional status note (e.g. Ready for Chess!)"
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>
          </div>
        )}
      </section>

      {/* Collapsible Phone & Browser Alerts Drawer (Closed by Default) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0f1620]">
        <button
          type="button"
          onClick={() => setShowAlertsDrawer(!showAlertsDrawer)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-purple-400" />
            Notifications &amp; Phone Alerts (Optional)
            {lobby?.notifyConfigured && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                Active
              </span>
            )}
          </span>
          {showAlertsDrawer ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showAlertsDrawer && (
          <div className="px-5 pb-5 pt-3 border-t border-slate-800 space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onToggleSound}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
                Sound Chime: {soundEnabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={handleEnableBrowserNotifs}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {notifPerm === 'granted' ? 'Browser Alerts Enabled' : 'Enable Browser Alerts'}
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="text-slate-300">
                <strong>Phone alerts when browser is closed:</strong> paste a free{' '}
                <code className="font-mono text-purple-300">ntfy.sh</code> topic or Discord/Slack webhook URL.
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={ntfyTopic}
                  onChange={(e) => setNtfyTopic(e.target.value)}
                  placeholder="ntfy.sh topic name (optional)"
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <input
                  type="text"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="Webhook URL (optional)"
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveNotify}
                  className="px-3.5 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 font-semibold cursor-pointer"
                >
                  Save Alerts
                </button>
                <button
                  type="button"
                  onClick={handleTestNotify}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  Send Test Ping
                </button>
                {notifyMsg && (
                  <span className={`flex items-center gap-1 ${notifyMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {notifyMsg.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                    {notifyMsg.text}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
