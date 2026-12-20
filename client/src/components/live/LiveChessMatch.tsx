import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Flag,
  FlipVertical2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import type { DebriefReport, LiveChessRoomPublic } from '../../../../shared/types';
import { api, setStoredDisplayName } from '../../api';
import { ChessBoard } from '../chess/ChessBoard';
import { playNotifyChime } from '../../utils/sound';
import { subscribeRoomUpdates } from '../../utils/realtime';

interface LiveChessMatchProps {
  roomId: string;
  playerId: string;
  displayName: string;
  initialRoom: LiveChessRoomPublic;
  soundEnabled: boolean;
  deepseekConfigured: boolean;
  onExit: () => void;
}

const CAPTURED_SYMBOL: Record<string, string> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

export function LiveChessMatch({
  roomId,
  playerId,
  displayName,
  initialRoom,
  soundEnabled,
  deepseekConfigured,
  onExit,
}: LiveChessMatchProps) {
  const [room, setRoom] = useState<LiveChessRoomPublic>(initialRoom);
  const [flipped, setFlipped] = useState<boolean>(initialRoom.yourColor === 'b');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);
  const [debrief, setDebrief] = useState<DebriefReport | null>(null);
  const [loadingDebrief, setLoadingDebrief] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [showDebrief, setShowDebrief] = useState(false);
  const prevVersionRef = useRef<number>(initialRoom.version);
  const prevTurnRef = useRef<string>(initialRoom.turn);
  const prevStatusRef = useRef<string>(initialRoom.status);

  useEffect(() => {
    const fetchRoom = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await api.getLiveChessRoom(roomId, playerId);
        const becameActive = prevStatusRef.current === 'waiting' && next.status === 'active';
        const becameMyTurn =
          next.status === 'active' &&
          next.yourColor !== 'spectator' &&
          next.turn === next.yourColor &&
          prevTurnRef.current !== next.turn;
        if (soundEnabled && next.version > prevVersionRef.current && (becameActive || becameMyTurn)) {
          playNotifyChime();
        }
        prevVersionRef.current = next.version;
        prevTurnRef.current = next.turn;
        prevStatusRef.current = next.status;
        setRoom(next);
      } catch {
        // ignore transient poll errors
      }
    };
    const unsubscribe = subscribeRoomUpdates(roomId, () => {
      fetchRoom();
    });
    const interval = setInterval(fetchRoom, 2000);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [roomId, playerId, soundEnabled]);

  const inviteUrl = `${window.location.origin}/?join=${room.roomId}`;

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleMove = async (from: string, to: string, promotion?: string) => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.submitLiveChessMove(room.roomId, { playerId, from, to, promotion });
      prevVersionRef.current = next.version;
      prevTurnRef.current = next.turn;
      prevStatusRef.current = next.status;
      setRoom(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const text = chatText.trim();
    setChatText('');
    try {
      const next = await api.sendLiveChessChat(room.roomId, { playerId, displayName, text });
      prevVersionRef.current = next.version;
      setRoom(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const handleResign = async () => {
    setBusy(true);
    setConfirmResign(false);
    try {
      const next = await api.resignLiveChess(room.roomId, playerId);
      setRoom(next);
    } finally {
      setBusy(false);
    }
  };

  const handleRematch = async () => {
    setBusy(true);
    try {
      const next = await api.rematchLiveChess(room.roomId, playerId);
      setRoom(next);
      setDebrief(null);
      setFlipped(next.yourColor === 'b');
    } finally {
      setBusy(false);
    }
  };

  const handleDebrief = async (useDeepSeek: boolean) => {
    setLoadingDebrief(true);
    try {
      const report = await api.getLiveChessDebrief(room.roomId, playerId, useDeepSeek);
      setDebrief(report);
    } finally {
      setLoadingDebrief(false);
    }
  };

  const heroColor: 'w' | 'b' = room.yourColor === 'b' ? 'b' : 'w';
  const opponentRef = room.yourColor === 'b' ? room.whitePlayer : room.blackPlayer;
  const selfRef = room.yourColor === 'b' ? room.blackPlayer : room.whitePlayer;
  const capturedByHero = heroColor === 'w' ? room.capturedByWhite : room.capturedByBlack;
  const capturedByOpp = heroColor === 'w' ? room.capturedByBlack : room.capturedByWhite;
  const isMyTurn =
    room.status === 'active' &&
    room.yourColor !== 'spectator' &&
    room.turn === room.yourColor &&
    !busy;
  const votedRematch = room.rematchVotes.includes(playerId);

  const movePairs: { num: number; white?: string; black?: string }[] = [];
  for (let i = 0; i < room.moveHistory.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      white: room.moveHistory[i]?.san,
      black: room.moveHistory[i + 1]?.san,
    });
  }

  let statusBanner = '';
  if (room.status === 'waiting') {
    statusBanner = 'Waiting for opponent to join… share the invite link or room code!';
  } else if (room.status === 'active') {
    statusBanner = isMyTurn ? 'Your turn to move!' : `Waiting for ${opponentRef?.displayName ?? 'opponent'}…`;
  } else if (room.winnerColor === 'draw') {
    statusBanner = `Game ended in a draw (${room.status}).`;
  } else if (room.winnerColor === room.yourColor) {
    statusBanner = `You won! (${room.status})`;
  } else {
    statusBanner = `${opponentRef?.displayName ?? 'Opponent'} won (${room.status}).`;
  }

  const handleExit = async () => {
    if (room.status === 'waiting' && room.hostId === playerId) {
      try {
        await api.cancelLiveChessRoom(room.roomId, playerId);
      } catch {
        // ignore
      }
    }
    onExit();
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExit}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> {room.status === 'waiting' && room.hostId === playerId ? 'Cancel Room' : 'Lobby'}
          </button>
          <span className="font-mono text-sm font-bold px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300">
            Room {room.roomId}
          </span>
          <button
            type="button"
            onClick={copyInvite}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-200 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Link Copied!' : 'Copy Invite Link'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFlipped(!flipped)}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            <FlipVertical2 className="w-3.5 h-3.5" /> Flip
          </button>
          {room.status === 'active' && room.yourColor !== 'spectator' && !confirmResign && (
            <button
              type="button"
              onClick={() => setConfirmResign(true)}
              disabled={busy}
              className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" /> Resign
            </button>
          )}
          {confirmResign && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResign}
                disabled={busy}
                className="text-xs px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer"
              >
                Confirm Resign
              </button>
              <button
                type="button"
                onClick={() => setConfirmResign(false)}
                className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-600 bg-slate-800 text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Spectator Resume Control Banner */}
      {room.yourColor === 'spectator' && !room.hasPasscode && (
        (() => {
          const seatedNames = [room.whitePlayer?.displayName, room.blackPlayer?.displayName].filter(
            (n): n is string => Boolean(n)
          );
          if (seatedNames.length === 0) return null;
          return (
            <div className="rounded-2xl border-2 border-amber-400/45 bg-amber-500/10 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-amber-100">
                Switched devices? Tap your name to resume playing here:
              </span>
              <div className="flex flex-wrap gap-2">
                {seatedNames.map((name) => (
                  <button
                    key={name}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError(null);
                      try {
                        const next = await api.joinLiveChessRoom(room.roomId, {
                          playerId,
                          displayName: name,
                        });
                        setStoredDisplayName(name);
                        prevVersionRef.current = next.version;
                        prevTurnRef.current = next.turn;
                        prevStatusRef.current = next.status;
                        setRoom(next);
                        setFlipped(next.yourColor === 'b');
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Could not resume seat.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm cursor-pointer"
                  >
                    Resume as {name}
                  </button>
                ))}
              </div>
            </div>
          );
        })()
      )}

      {/* Prominent Invite Card while Waiting */}
      {room.status === 'waiting' && (
        <div className="rounded-2xl border-2 border-sky-400/50 bg-sky-950/35 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
          <div className="space-y-1">
            <div className="text-lg font-bold text-white">Invite Your Friend</div>
            <p className="text-sm text-sky-100/90">
              Send this link by text or email. Once they tap it, your game starts automatically!
            </p>
            <div className="text-xs font-mono text-sky-200 break-all pt-0.5">{inviteUrl}</div>
          </div>
          <button
            type="button"
            onClick={copyInvite}
            className="px-6 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-base flex items-center gap-2 cursor-pointer shrink-0 shadow-lg"
          >
            {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
            {copied ? 'Link Copied!' : 'Copy Invite Link'}
          </button>
        </div>
      )}

      {/* Huge Unmistakable Turn Banner */}
      <div
        className={`rounded-2xl px-5 py-3.5 text-base sm:text-lg font-bold border-2 flex flex-wrap items-center justify-between gap-3 shadow-md ${
          room.status === 'waiting'
            ? 'bg-slate-900/70 border-slate-700 text-slate-200'
            : isMyTurn
            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
            : room.status !== 'active'
            ? 'bg-amber-500/20 border-amber-400 text-amber-100'
            : 'bg-slate-900/80 border-slate-700 text-slate-300'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Users className="w-5 h-5 shrink-0" />
          <span>
            {isMyTurn
              ? 'YOUR TURN — Tap a piece, then tap a green dot to move'
              : statusBanner}
          </span>
        </div>
        {room.status !== 'active' && room.status !== 'waiting' && room.yourColor !== 'spectator' && (
          <button
            type="button"
            onClick={handleRematch}
            disabled={busy || votedRematch}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold text-sm cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {votedRematch ? 'Waiting for opponent…' : 'Play Again (Swap Colors)'}
          </button>
        )}
      </div>

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,560px)_1fr] gap-6 items-start">
        {/* Board Column */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-300 px-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold">
                {opponentRef ? opponentRef.displayName : 'Waiting for opponent…'}
              </span>
              <span className="text-slate-500 font-mono">
                ({heroColor === 'w' ? 'Black' : 'White'})
              </span>
              <span className="tracking-tighter text-slate-400">
                {capturedByOpp.map((s, i) => (
                  <span key={i}>{CAPTURED_SYMBOL[s] ?? s}</span>
                ))}
              </span>
            </div>
            {room.materialDeltaForYou < 0 && (
              <span className="font-mono text-rose-300">+{Math.abs(room.materialDeltaForYou)}</span>
            )}
          </div>

          <ChessBoard
            fen={room.fen}
            heroColor={heroColor}
            flipped={flipped}
            interactive={isMyTurn}
            inCheck={room.inCheck}
            lastMove={room.lastMove}
            legalMoves={room.legalMoves}
            onMove={handleMove}
          />

          <div className="flex items-center justify-between text-xs text-slate-300 px-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">
                {selfRef?.displayName ?? displayName} (You)
              </span>
              <span className="text-slate-500 font-mono">
                ({heroColor === 'w' ? 'White' : 'Black'})
              </span>
              <span className="tracking-tighter text-slate-300">
                {capturedByHero.map((s, i) => (
                  <span key={i}>{CAPTURED_SYMBOL[s] ?? s}</span>
                ))}
              </span>
            </div>
            {room.materialDeltaForYou > 0 && (
              <span className="font-mono text-emerald-300">+{room.materialDeltaForYou}</span>
            )}
          </div>
        </div>

        {/* Right Column: Chat, Moves, Debrief */}
        <div className="space-y-4">
          {/* Live Table Chat */}
          <div className="rounded-2xl border border-slate-800 bg-[#121923] p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <MessageSquare className="w-4 h-4 text-emerald-400" />
              Live Chat
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {room.chat.length === 0 ? (
                <p className="text-xs text-slate-500">Say hello or share table talk…</p>
              ) : (
                room.chat.map((m) => (
                  <div
                    key={m.id}
                    className={`text-xs rounded-lg px-2.5 py-1.5 border ${
                      m.senderId === playerId
                        ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-200'
                    }`}
                  >
                    <span className="font-semibold">{m.senderName}:</span> {m.text}
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleChat} className="flex gap-2">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Type a message…"
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Moves */}
          <div className="rounded-2xl border border-slate-800 bg-[#121923] p-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Move List
            </div>
            {movePairs.length === 0 ? (
              <p className="text-xs text-slate-500">No moves yet.</p>
            ) : (
              <div className="max-h-44 overflow-y-auto pr-1 space-y-1 font-mono text-xs">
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

          {/* Collapsible Debrief */}
          <div className="rounded-2xl border border-slate-800 bg-[#121923]">
            <button
              type="button"
              onClick={() => setShowDebrief(!showDebrief)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-purple-300 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Game Coaching (Optional)
              </span>
              {showDebrief ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showDebrief && (
              <div className="px-4 pb-4 space-y-2.5 border-t border-slate-800 pt-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={loadingDebrief}
                    onClick={() => handleDebrief(false)}
                    className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    Quick Review
                  </button>
                  <button
                    type="button"
                    disabled={loadingDebrief || !deepseekConfigured}
                    onClick={() => handleDebrief(true)}
                    className="text-xs px-3 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 disabled:opacity-40 border border-purple-500/40 text-purple-200 cursor-pointer"
                  >
                    {loadingDebrief ? 'Analyzing…' : 'Smart AI Review'}
                  </button>
                </div>
                {debrief ? (
                  <div className="text-xs space-y-1.5 text-slate-200">
                    <p>{debrief.summary}</p>
                    <p className="text-emerald-200">{debrief.exploitativeAdjustment}</p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Tap a button above to review how the match is going.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
