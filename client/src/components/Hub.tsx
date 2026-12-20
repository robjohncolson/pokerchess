import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Crown,
  Radio,
  Spade,
  Sparkles,
  Users,
} from 'lucide-react';
import type { HealthStatus, LiveLobbyState, UserProfile } from '../../../shared/types';
import type { ActiveTab } from '../App';

interface HubProps {
  health: HealthStatus | null;
  profile: UserProfile | null;
  lobby: LiveLobbyState | null;
  onNavigate: (tab: ActiveTab) => void;
  onJoinRoom: (roomId: string) => void;
}

export function Hub({ health, profile, lobby, onNavigate, onJoinRoom }: HubProps) {
  const [selectedGame, setSelectedGame] = useState<'chess' | 'poker' | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const waitingRooms = lobby?.openRooms.filter((r) => r.status === 'waiting') ?? [];
  const topWaitingRoom = waitingRooms[0] ?? null;

  const matchingRooms = selectedGame
    ? waitingRooms.filter((r) => r.gameType === selectedGame)
    : [];

  const prog = profile?.progression;
  const aiLabel = health?.deepseekConfigured ? 'Smart AI (Online)' : 'Built-in Computer (Offline)';

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Priority Banner if ANY Live Human Is Waiting */}
      {topWaitingRoom && (
        <div className="rounded-2xl border-2 border-emerald-400/70 bg-emerald-950/50 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shrink-0">
              <Radio className="w-6 h-6" />
            </div>
            <div>
              <div className="text-lg font-bold text-white">
                {topWaitingRoom.hostName} is waiting to play{' '}
                {topWaitingRoom.gameType === 'chess' ? 'Chess' : 'Poker'}!
              </div>
              <div className="text-sm text-emerald-200">
                Room <span className="font-mono font-semibold">{topWaitingRoom.roomId}</span> · Tap the button to jump right in.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onJoinRoom(topWaitingRoom.roomId)}
            className="px-6 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-base flex items-center gap-2 transition cursor-pointer shadow-lg"
          >
            Join Game <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Step 1: What would you like to play? */}
      <section className="space-y-4">
        <div className="text-center space-y-1.5 pt-2">
          <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
            What would you like to play?
          </h1>
          <p className="text-base text-slate-300">
            Pick a game below. We’ll match you with a live friend first, or start a smart opponent right away.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <button
            type="button"
            onClick={() => setSelectedGame('chess')}
            className={`p-7 rounded-2xl border-2 text-left transition cursor-pointer flex flex-col gap-3 shadow-lg ${
              selectedGame === 'chess'
                ? 'bg-amber-500/15 border-amber-400 ring-2 ring-amber-400/30'
                : 'bg-[#121923] border-slate-700 hover:border-amber-400/70'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
              <Crown className="w-8 h-8 text-amber-300" />
            </div>
            <div className="text-2xl font-bold text-white">Chess</div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Classic 1-on-1 board game. Tap a piece, then tap a green dot to move.
            </p>
            {waitingRooms.some((r) => r.gameType === 'chess') && (
              <span className="self-start text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-400 text-slate-950">
                Friend Waiting Now
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSelectedGame('poker')}
            className={`p-7 rounded-2xl border-2 text-left transition cursor-pointer flex flex-col gap-3 shadow-lg ${
              selectedGame === 'poker'
                ? 'bg-emerald-500/15 border-emerald-400 ring-2 ring-emerald-400/30'
                : 'bg-[#121923] border-slate-700 hover:border-emerald-400/70'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
              <Spade className="w-8 h-8 text-emerald-300" />
            </div>
            <div className="text-2xl font-bold text-white">Texas Hold’em Poker</div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Beginner-friendly cards &amp; betting. Hand rankings and rules stay visible the whole time.
            </p>
            {waitingRooms.some((r) => r.gameType === 'poker') && (
              <span className="self-start text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-400 text-slate-950">
                Friend Waiting Now
              </span>
            )}
          </button>
        </div>
      </section>

      {/* Step 2: Smart Priority Choices (Live Human → Invite Friend → Smart AI) */}
      {selectedGame && (
        <section className="rounded-2xl border border-slate-700 bg-[#121923] p-6 space-y-4 shadow-xl animate-card-in">
          <h2 className="text-xl font-bold text-white text-center">
            Who would you like to play {selectedGame === 'chess' ? 'Chess' : 'Poker'} with?
          </h2>

          <div className="space-y-3 max-w-xl mx-auto">
            {/* Priority 1: Join a Live Human Waiting Right Now */}
            {matchingRooms.map((r) => (
              <button
                key={r.roomId}
                type="button"
                onClick={() => onJoinRoom(r.roomId)}
                className="w-full py-4 px-5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-base flex items-center justify-between transition cursor-pointer shadow-lg"
              >
                <span className="flex items-center gap-2.5">
                  <Radio className="w-5 h-5" />
                  Join {r.hostName}’s Live Game ({r.roomId})
                </span>
                <ArrowRight className="w-5 h-5" />
              </button>
            ))}

            {/* Priority 1b: Play with a Friend via Link */}
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className={`w-full py-4 px-5 rounded-xl font-bold text-base flex items-center justify-between transition cursor-pointer border-2 ${
                matchingRooms.length === 0
                  ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-slate-950 shadow-lg'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Users className="w-5 h-5" />
                Play with a Friend (Live Link)
              </span>
              <ArrowRight className="w-5 h-5" />
            </button>

            {/* Priority 2 / 3: Smart AI (DeepSeek preferred, offline algorithm fallback) */}
            <button
              type="button"
              onClick={() => onNavigate(selectedGame)}
              className="w-full py-4 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 border-2 border-slate-600 hover:border-amber-400/70 text-white font-bold text-base flex items-center justify-between transition cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-amber-300" />
                <span>
                  Practice vs {aiLabel}
                </span>
              </span>
              <ArrowRight className="w-5 h-5" />
            </button>
            <p className="text-center text-xs text-slate-400">
              Automatically prefers a live person, then smart online AI, and falls back to offline computer if disconnected.
            </p>
          </div>
        </section>
      )}

      {/* Collapsible Details Drawer (Hidden by Default) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0f1620]">
        <button
          type="button"
          onClick={() => setShowDetails(!showDetails)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
        >
          <span>More Details &amp; Your Stats</span>
          {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showDetails && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-800 space-y-4 text-sm text-slate-300">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
                <div className="text-xs text-slate-400">Poker Hands Played</div>
                <div className="text-xl font-mono font-bold text-emerald-300 mt-0.5">
                  {profile?.poker.handsPlayed ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
                <div className="text-xs text-slate-400">Chess Games Finished</div>
                <div className="text-xl font-mono font-bold text-amber-300 mt-0.5">
                  {profile?.chess.gamesPlayed ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5">
                <div className="text-xs text-slate-400">Live Reads Nailed</div>
                <div className="text-xl font-mono font-bold text-purple-300 mt-0.5">
                  {prog?.archetypeReadsTotal
                    ? `${prog.archetypeReadsCorrect}/${prog.archetypeReadsTotal}`
                    : '0'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('lab')}
              className="text-sm font-semibold text-purple-300 hover:text-purple-200 flex items-center gap-1 cursor-pointer"
            >
              Open Full Stats &amp; Archetype Guide <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
