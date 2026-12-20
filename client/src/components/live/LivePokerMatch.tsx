import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  LogOut,
  MessageSquare,
  Play,
  Send,
} from 'lucide-react';
import type { LivePokerRoomPublic, PokerActionType } from '../../../../shared/types';
import { api, setStoredDisplayName } from '../../api';
import { PlayingCard } from '../poker/PlayingCard';
import { PokerRulesPanel } from '../poker/PokerRulesPanel';
import { playNotifyChime } from '../../utils/sound';
import { subscribeRoomUpdates } from '../../utils/realtime';

interface LivePokerMatchProps {
  roomId: string;
  playerId: string;
  displayName: string;
  initialRoom: LivePokerRoomPublic;
  soundEnabled: boolean;
  onExit: () => void;
}

function getSeatPositions(count: number): { top: string; left: string }[] {
  if (count <= 1) return [{ top: '85%', left: '50%' }];
  if (count === 2) {
    return [
      { top: '85%', left: '50%' },
      { top: '15%', left: '50%' },
    ];
  }
  if (count === 3) {
    return [
      { top: '85%', left: '50%' },
      { top: '20%', left: '24%' },
      { top: '20%', left: '76%' },
    ];
  }
  if (count === 4) {
    return [
      { top: '85%', left: '50%' },
      { top: '50%', left: '13%' },
      { top: '15%', left: '50%' },
      { top: '50%', left: '87%' },
    ];
  }
  if (count === 5) {
    return [
      { top: '85%', left: '50%' },
      { top: '60%', left: '12%' },
      { top: '18%', left: '26%' },
      { top: '18%', left: '74%' },
      { top: '60%', left: '88%' },
    ];
  }
  return [
    { top: '85%', left: '50%' },
    { top: '64%', left: '11%' },
    { top: '22%', left: '19%' },
    { top: '13%', left: '50%' },
    { top: '22%', left: '81%' },
    { top: '64%', left: '89%' },
  ];
}

export function LivePokerMatch({
  roomId,
  playerId,
  displayName,
  initialRoom,
  soundEnabled,
  onExit,
}: LivePokerMatchProps) {
  const [room, setRoom] = useState<LivePokerRoomPublic>(initialRoom);
  const [betAmount, setBetAmount] = useState<number>(initialRoom.bigBlind * 2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);
  const prevActionSeatRef = useRef<number | null>(initialRoom.actionSeat);

  useEffect(() => {
    if (room.legalActions) {
      setBetAmount(room.legalActions.minRaiseTo);
    }
  }, [room.legalActions?.minRaiseTo, room.phase, room.actionSeat]);

  useEffect(() => {
    const fetchRoom = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await api.getLivePokerRoom(roomId, playerId);
        const becameMyTurn =
          next.yourSeatIndex !== null &&
          next.actionSeat === next.yourSeatIndex &&
          prevActionSeatRef.current !== next.actionSeat;
        if (soundEnabled && becameMyTurn) {
          playNotifyChime();
        }
        prevActionSeatRef.current = next.actionSeat;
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

  const handleStartHand = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.startLivePokerHand(room.roomId, playerId);
      setRoom(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not deal hand.');
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (action: PokerActionType, amount?: number) => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.submitLivePokerAction(room.roomId, {
        playerId,
        action,
        amount,
      });
      prevActionSeatRef.current = next.actionSeat;
      setRoom(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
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
      const next = await api.sendLivePokerChat(room.roomId, { playerId, displayName, text });
      setRoom(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat failed.');
    }
  };

  const handleLeave = async () => {
    try {
      await api.leaveLivePokerRoom(room.roomId, playerId);
    } catch {
      // ignore
    }
    onExit();
  };

  // Rotate seats so "You" sit at bottom index 0
  const yourIdx = room.yourSeatIndex ?? 0;
  const rotatedSeats = room.seats.map(
    (_, offset) => room.seats[(yourIdx + offset) % room.seats.length]
  );
  const positions = getSeatPositions(rotatedSeats.length);
  const legal = room.legalActions;
  const canDeal =
    room.seats.length >= 2 &&
    (room.phase === 'waiting' || room.phase === 'showdown') &&
    room.hostId === playerId;

  const setPotFraction = (fraction: number) => {
    if (!legal) return;
    const raw = room.currentBet + Math.max(room.bigBlind, Math.round((room.pot * fraction) / 5) * 5);
    setBetAmount(Math.max(legal.minRaiseTo, Math.min(legal.maxBetTo, raw)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Lobby
          </button>
          <span className="font-mono text-sm font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
            Table {room.roomId}
          </span>
          <span className="text-xs font-mono text-slate-400">
            {room.seats.length}/{room.maxPlayers} players · ${room.smallBlind}/${room.bigBlind}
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
          {canDeal && (
            <button
              type="button"
              onClick={handleStartHand}
              disabled={busy}
              className="flex items-center gap-1.5 text-xs px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {room.phase === 'waiting' ? 'Deal First Hand' : 'Deal Next Hand'}
            </button>
          )}
          <button
            type="button"
            onClick={handleLeave}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Leave
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2">
          {error}
        </div>
      )}

      {/* Spectator Resume Control Banner */}
      {room.yourSeatIndex === null && !room.hasPasscode && room.seats.length > 0 && (
        <div className="rounded-2xl border-2 border-emerald-400/45 bg-emerald-500/10 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold text-emerald-100">
            Switched devices? Tap your name to resume playing here:
          </span>
          <div className="flex flex-wrap gap-2">
            {room.seats.map((s) => (
              <button
                key={s.seatIndex}
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    const next = await api.joinLivePokerRoom(room.roomId, {
                      playerId,
                      displayName: s.displayName,
                    });
                    setStoredDisplayName(s.displayName);
                    prevActionSeatRef.current = next.actionSeat;
                    setRoom(next);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Could not resume seat.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-sm cursor-pointer"
              >
                Resume as {s.displayName}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5 items-start">
        <div className="space-y-4">
          {/* Felt Table */}
          <div className="relative h-[430px] sm:h-[470px] w-full flex items-center justify-center">
            <div className="poker-felt w-[94%] sm:w-[88%] h-[74%] rounded-[999px] relative flex flex-col items-center justify-center gap-3 px-4">
              <div className="text-center space-y-0.5">
                <div className="text-[10px] uppercase tracking-[0.2em] text-emerald-100/75 font-semibold">
                  {room.phase === 'waiting'
                    ? 'Waiting for Players'
                    : room.phase === 'showdown'
                    ? 'Showdown'
                    : `${room.phase} · Hand #${room.handNumber}`}
                </div>
                <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-slate-950/60 border border-amber-400/35 text-amber-200 font-mono text-sm font-bold">
                  Pot: ${room.pot}
                </div>
              </div>

              <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                {[0, 1, 2, 3, 4].map((slot) => {
                  const card = room.communityCards[slot];
                  return card ? (
                    <PlayingCard key={card} card={card} size="md" fourColor />
                  ) : (
                    <div
                      key={slot}
                      className="w-12 h-17 rounded-lg border border-dashed border-emerald-200/25 bg-black/15"
                    />
                  );
                })}
              </div>

              {room.statusMessage && (
                <div className="text-[11px] text-center text-emerald-100/90 bg-slate-950/55 px-3 py-1 rounded-full border border-emerald-400/25 max-w-sm">
                  {room.statusMessage}
                </div>
              )}
            </div>

            {rotatedSeats.map((s, idx) => {
              const pos = positions[idx] ?? { top: '50%', left: '50%' };
              const isActing = room.actionSeat === s.seatIndex;
              const showBack =
                !s.isYou &&
                !s.folded &&
                !s.holeCards &&
                room.phase !== 'waiting';

              return (
                <div
                  key={s.playerId}
                  style={{ top: pos.top, left: pos.left }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-10 w-36 sm:w-44"
                >
                  <div className="flex justify-center -space-x-2 mb-1">
                    {s.holeCards ? (
                      <>
                        <PlayingCard card={s.holeCards[0]} size={s.isYou ? 'md' : 'sm'} fourColor />
                        <PlayingCard card={s.holeCards[1]} size={s.isYou ? 'md' : 'sm'} fourColor />
                      </>
                    ) : showBack ? (
                      <>
                        <PlayingCard card={null} size="sm" />
                        <PlayingCard card={null} size="sm" />
                      </>
                    ) : null}
                  </div>
                  <div
                    className={`rounded-xl px-2.5 py-2 border backdrop-blur-md shadow-xl ${
                      s.folded
                        ? 'bg-slate-950/65 border-slate-800 opacity-55'
                        : isActing
                        ? 'bg-slate-900/95 border-emerald-400 ring-2 ring-emerald-400/35'
                        : s.isYou
                        ? 'bg-slate-900/95 border-amber-400/45'
                        : 'bg-slate-900/90 border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-white truncate">
                        {s.displayName}
                        {s.isYou ? ' (You)' : ''}
                      </span>
                      {s.isDealer && (
                        <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center shrink-0">
                          D
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between mt-0.5 text-[11px] font-mono">
                      <span className="text-emerald-300 font-bold">${s.stack}</span>
                      <span className="text-slate-400">{s.positionLabel}</span>
                    </div>
                    {s.lastActionLabel && (
                      <div className="text-[10px] font-mono text-amber-200 mt-0.5 truncate">
                        {s.lastActionLabel}
                      </div>
                    )}
                    {s.betThisStreet > 0 && (
                      <div className="mt-1 text-center">
                        <span className="inline-block text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200">
                          Bet ${s.betThisStreet}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action Console */}
          {legal && (
            <div className="rounded-2xl border border-emerald-500/40 bg-[#121a24] p-4 space-y-3 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-300 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Your Turn to Act
                </span>
                <div className="flex gap-3 font-mono text-slate-300">
                  {legal.callAmount > 0 && <span>Pot Odds: {legal.potOddsPct}%</span>}
                  <span>To Call: ${legal.callAmount}</span>
                </div>
              </div>

              {(legal.canBet || legal.canRaise) && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="range"
                    min={legal.minRaiseTo}
                    max={legal.maxBetTo}
                    step={Math.max(5, Math.floor(room.smallBlind / 2))}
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
                  {[
                    { label: '1/3', f: 0.33 },
                    { label: '1/2', f: 0.5 },
                    { label: '2/3', f: 0.67 },
                    { label: 'Pot', f: 1 },
                  ].map((b) => (
                    <button
                      key={b.label}
                      type="button"
                      onClick={() => setPotFraction(b.f)}
                      className="px-2 py-1 rounded-md text-xs font-mono bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  disabled={!legal.canFold || busy}
                  onClick={() => handleAction('fold')}
                  className="py-2.5 px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-35 border border-rose-500/35 text-rose-100 cursor-pointer flex flex-col items-center"
                >
                  <span className="font-bold text-sm">Fold</span>
                  <span className="text-[11px] opacity-80">Give up hand</span>
                </button>
                <button
                  type="button"
                  disabled={(!legal.canCheck && !legal.canCall) || busy}
                  onClick={() => handleAction(legal.canCheck ? 'check' : 'call')}
                  className="py-2.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-slate-500 text-white cursor-pointer flex flex-col items-center"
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
                  disabled={(!legal.canBet && !legal.canRaise) || busy}
                  onClick={() => handleAction(legal.canBet ? 'bet' : 'raise', betAmount)}
                  className="py-2.5 px-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-35 text-slate-950 cursor-pointer flex flex-col items-center"
                >
                  <span className="font-bold text-sm">
                    {legal.canBet ? `Bet $${betAmount}` : `Raise $${betAmount}`}
                  </span>
                  <span className="text-[11px] opacity-80">Add chips</span>
                </button>
                <button
                  type="button"
                  disabled={(!legal.canBet && !legal.canRaise) || busy}
                  onClick={() => handleAction('all_in', legal.maxBetTo)}
                  className="py-2.5 px-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-35 border border-amber-400/50 text-amber-100 cursor-pointer flex flex-col items-center"
                >
                  <span className="font-bold text-sm">All-In</span>
                  <span className="text-[11px] opacity-85">All ${legal.maxBetTo}</span>
                </button>
              </div>
            </div>
          )}

          {room.showdown && (
            <div className="rounded-2xl border border-amber-400/40 bg-[#121923] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-amber-400 font-semibold">
                  Showdown Winner
                </div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {room.showdown.winners
                    .map((w) => `${w.name} won $${w.amountWon} (${w.description})`)
                    .join(' · ')}
                </div>
              </div>
              {canDeal && (
                <button
                  type="button"
                  onClick={handleStartHand}
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer"
                >
                  Deal Next Hand
                </button>
              )}
            </div>
          )}
        </div>

        {/* Always-Visible Rules + Live Chat Sidebar */}
        <div className="space-y-4">
          <PokerRulesPanel phase={room.phase} />
          <aside className="rounded-2xl border border-slate-800 bg-[#121923] p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <MessageSquare className="w-4 h-4 text-emerald-400" />
              Table Talk Chat
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
              {room.chat.length === 0 ? (
                <p className="text-xs text-slate-500">Bluff, needle, or say good hand…</p>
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
                placeholder="Say something…"
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </aside>
        </div>
      </div>
    </div>
  );
}
