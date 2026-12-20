import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Lock,
  Radio,
  Smartphone,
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
  onLobbyChange: (l: LiveLobbyState) => void;
}

export function LiveLobby({
  lobby,
  health,
  soundEnabled,
  onToggleSound,
  initialJoinCode,
  onClearJoinCode,
  onLobbyChange,
}: LiveLobbyProps) {
  const [playerId] = useState<string>(() => getOrCreatePlayerId());
  const [displayName, setDisplayName] = useState<string>(() => getStoredDisplayName() || 'Player');
  const [myStatus, setMyStatus] = useState<LivePlayerStatus>('browsing');
  const [statusNote, setStatusNote] = useState<string>('');
  const [activeChess, setActiveChess] = useState<LiveChessRoomPublic | null>(null);
  const [activePoker, setActivePoker] = useState<LivePokerRoomPublic | null>(null);

  const [chessColor, setChessColor] = useState<'w' | 'b' | 'random'>('random');
  const [chessPasscode, setChessPasscode] = useState('');
  const [pokerMax, setPokerMax] = useState(4);
  const [pokerPasscode, setPokerPasscode] = useState('');

  const [joinCode, setJoinCode] = useState('');
  const [joinPasscode, setJoinPasscode] = useState('');
  const [pendingRoom, setPendingRoom] = useState<{ roomId: string; gameType: 'chess' | 'poker'; hasPasscode: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Notifications config
  const [ntfyTopic, setNtfyTopic] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [notifyMsg, setNotifyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  // Handle ?join=CODE URL links automatically
  useEffect(() => {
    if (!initialJoinCode) return;
    const code = initialJoinCode.trim().toUpperCase();
    onClearJoinCode();
    setJoinCode(code);
    handleLookupAndJoin(code, '');
  }, [initialJoinCode]);

  // Send heartbeat while inside the lobby
  useEffect(() => {
    let active = true;
    const beat = async () => {
      try {
        const next = await api.sendLiveHeartbeat({
          playerId,
          displayName: displayName.trim() || 'Player',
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
        displayName: displayName.trim() || 'Player',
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
      setError(err instanceof Error ? err.message : 'Could not create Chess room.');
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
      setError(err instanceof Error ? err.message : 'Could not create Poker table.');
    } finally {
      setBusy(false);
    }
  };

  const performJoin = async (roomId: string, gameType: 'chess' | 'poker', passcode: string) => {
    setBusy(true);
    setError(null);
    try {
      if (gameType === 'chess') {
        const room = await api.joinLiveChessRoom(roomId, {
          playerId,
          displayName: displayName.trim() || 'Player',
          passcode: passcode || undefined,
        });
        setActiveChess(room);
      } else {
        const room = await api.joinLivePokerRoom(roomId, {
          playerId,
          displayName: displayName.trim() || 'Player',
          passcode: passcode || undefined,
        });
        setActivePoker(room);
      }
      setPendingRoom(null);
      setJoinPasscode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join room.');
    } finally {
      setBusy(false);
    }
  };

  const handleLookupAndJoin = async (codeRaw: string, passcode: string) => {
    const code = codeRaw.trim().toUpperCase();
    if (!code) return;
    setBusy(true);
    setError(null);
    try {
      const meta = await api.getLiveRoomMeta(code);
      if (meta.hasPasscode && !passcode) {
        setPendingRoom({ roomId: meta.roomId, gameType: meta.gameType, hasPasscode: true });
        return;
      }
      await performJoin(meta.roomId, meta.gameType, passcode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Room not found.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinListing = (r: OpenRoomListing) => {
    if (r.hasPasscode) {
      setPendingRoom({ roomId: r.roomId, gameType: r.gameType, hasPasscode: true });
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
      setNotifyMsg({ ok: true, text: 'Alert settings saved!' });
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
        text: res.ok ? `Sent test alert via ${res.sentTo.join(', ')}!` : res.error || 'Send failed.',
      });
    } catch (err) {
      setNotifyMsg({ ok: false, text: err instanceof Error ? err.message : 'Test failed.' });
    }
  };

  if (activeChess) {
    return (
      <LiveChessMatch
        roomId={activeChess.roomId}
        playerId={playerId}
        displayName={displayName}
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
        displayName={displayName}
        initialRoom={activePoker}
        soundEnabled={soundEnabled}
        onExit={() => setActivePoker(null)}
      />
    );
  }

  const onlinePlayers = lobby?.onlinePlayers ?? [];
  const openRooms = lobby?.openRooms ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Radio className="w-6 h-6 text-emerald-400" />
            Live Matchmaking Lobby
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Play real people (like your dad!) via direct invite link or open lobby — with sound chimes, browser alerts, and optional phone pings.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSound}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-500" />}
            Chime {soundEnabled ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={handleEnableBrowserNotifs}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-purple-500/35 bg-purple-500/12 hover:bg-purple-500/20 text-purple-200 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            {notifPerm === 'granted' ? 'Browser Alerts On' : 'Enable Browser Alerts'}
          </button>
        </div>
      </div>

      {/* Your Name & Status */}
      <section className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-3">
          <div>
            <label className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Your Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => saveName(e.target.value)}
              placeholder="e.g. Robert"
              className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Status Note (Optional)
            </label>
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="e.g. Ready for a quick Chess game!"
              className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'browsing', label: 'Just Browsing', cls: 'border-slate-700 text-slate-300' },
              { id: 'open_chess', label: '♟ Open for Chess', cls: 'border-amber-500/50 bg-amber-500/15 text-amber-200' },
              { id: 'open_poker', label: '♠ Open for Poker', cls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleStatusChange(opt.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                myStatus === opt.id
                  ? `${opt.cls} ring-2 ring-white/20`
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-2.5">
          {error}
        </div>
      )}

      {/* Passcode Prompt Modal */}
      {pendingRoom && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 flex flex-wrap items-center gap-3">
          <Lock className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-xs text-amber-100">
            Room <strong className="font-mono">{pendingRoom.roomId}</strong> requires a passcode:
          </span>
          <input
            type="text"
            value={joinPasscode}
            onChange={(e) => setJoinPasscode(e.target.value)}
            placeholder="Passcode"
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => performJoin(pendingRoom.roomId, pendingRoom.gameType, joinPasscode)}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
          >
            Join Room
          </button>
          <button
            type="button"
            onClick={() => setPendingRoom(null)}
            className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Create Rooms */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-amber-300">
            <Crown className="w-5 h-5" /> Create Live Chess Match (1v1)
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {(
              [
                { id: 'w', label: 'White' },
                { id: 'b', label: 'Black' },
                { id: 'random', label: 'Random' },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setChessColor(c.id)}
                className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                  chessColor === c.id
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={chessPasscode}
            onChange={(e) => setChessPasscode(e.target.value)}
            placeholder="Optional room passcode (leave blank for open)"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleCreateChess}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Create Chess Room
          </button>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-emerald-300">
            <Spade className="w-5 h-5" /> Create Live Poker Table (Digital)
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {[2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setPokerMax(n)}
                className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                  pokerMax === n
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                {n === 2 ? 'HU (2)' : `${n}-Max`}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={pokerPasscode}
            onChange={(e) => setPokerPasscode(e.target.value)}
            placeholder="Optional table passcode (leave blank for open)"
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleCreatePoker}
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Create Poker Table
          </button>
        </div>
      </section>

      {/* Open Rooms & Players + Join by Code */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              Open Rooms ({openRooms.length})
            </span>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleLookupAndJoin(joinCode, '');
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Code (e.g. CH4K9)"
                className="w-28 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs text-white cursor-pointer"
              >
                Join
              </button>
            </form>
          </div>

          {openRooms.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No active rooms right now — create a Chess room or Poker table above!
            </p>
          ) : (
            <div className="space-y-2">
              {openRooms.map((r) => (
                <div
                  key={r.roomId}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-white">{r.roomId}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          r.gameType === 'chess'
                            ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                            : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        }`}
                      >
                        {r.gameType === 'chess' ? 'Chess' : 'Poker'}
                      </span>
                      {r.hasPasscode && <Lock className="w-3 h-3 text-slate-400" />}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Host: {r.hostName} · {r.playerCount}/{r.maxPlayers} · {r.status}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyRoomLink(r.roomId)}
                      className="p-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      title="Copy invite link"
                    >
                      {copiedId === r.roomId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJoinListing(r)}
                      className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
                    >
                      Join
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
          <div className="text-sm font-semibold text-white flex items-center gap-2">
            <Radio className="w-4 h-4 text-sky-400" />
            Online Players ({onlinePlayers.length})
          </div>
          {onlinePlayers.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              Waiting for players to check in…
            </p>
          ) : (
            <div className="space-y-2">
              {onlinePlayers.map((p) => (
                <div
                  key={p.playerId}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {p.displayName} {p.playerId === playerId ? <span className="text-slate-500">(you)</span> : null}
                    </div>
                    {p.note && <div className="text-[11px] text-slate-400 italic">“{p.note}”</div>}
                  </div>
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                      p.status === 'open_chess'
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                        : p.status === 'open_poker'
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                        : p.status === 'in_game'
                        ? 'bg-purple-500/15 border-purple-500/35 text-purple-200'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    {p.status === 'open_chess'
                      ? 'Open: Chess'
                      : p.status === 'open_poker'
                      ? 'Open: Poker'
                      : p.status === 'in_game'
                      ? 'In Game'
                      : 'Browsing'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Optional Phone Alerts (ntfy.sh / Webhook) */}
      <section className="rounded-2xl border border-slate-800 bg-[#121923] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-purple-300">
            <Smartphone className="w-4 h-4" />
            Optional Phone Alerts (When Browser Is Closed)
          </div>
          {lobby?.notifyConfigured && (
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
              Configured {lobby.ntfyTopicMasked ? `(ntfy: ${lobby.ntfyTopicMasked})` : ''}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Install the free <strong>ntfy</strong> app on your phone, subscribe to a private topic name (e.g. <code className="font-mono text-purple-300">robert-pokerchess-8421</code>), and paste it below. Whenever someone opens a game or flips to “Open for Chess/Poker”, your phone gets a tap-to-join alert! Or paste a Discord/Slack webhook URL.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            value={ntfyTopic}
            onChange={(e) => setNtfyTopic(e.target.value)}
            placeholder="ntfy.sh topic name (optional)"
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
          <input
            type="text"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="Discord / Slack webhook URL (optional)"
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveNotify}
            className="px-3.5 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-xs font-semibold cursor-pointer"
          >
            Save Alert Settings
          </button>
          <button
            type="button"
            onClick={handleTestNotify}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs cursor-pointer"
          >
            Send Test Ping
          </button>
          {notifyMsg && (
            <span className={`text-xs flex items-center gap-1 ${notifyMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
              {notifyMsg.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
              {notifyMsg.text}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
