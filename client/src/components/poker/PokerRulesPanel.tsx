import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

interface PokerRulesPanelProps {
  phase?: string;
  currentHandName?: string;
}

const HAND_RANKINGS = [
  { rank: 1, name: 'Royal Flush', desc: 'A–K–Q–J–10 same suit', example: 'A♠ K♠ Q♠ J♠ 10♠', matchKey: 'royal flush' },
  { rank: 2, name: 'Straight Flush', desc: '5 in a row, same suit', example: '9♥ 8♥ 7♥ 6♥ 5♥', matchKey: 'straight flush' },
  { rank: 3, name: 'Four of a Kind', desc: '4 cards of same rank', example: 'Q♠ Q♥ Q♦ Q♣ 4♠', matchKey: 'four of a kind' },
  { rank: 4, name: 'Full House', desc: '3 of a kind + a pair', example: 'J♠ J♥ J♦ 8♣ 8♠', matchKey: 'full house' },
  { rank: 5, name: 'Flush', desc: 'Any 5 of same suit', example: 'A♦ 10♦ 7♦ 4♦ 2♦', matchKey: 'flush' },
  { rank: 6, name: 'Straight', desc: '5 in a row, any suits', example: '8♠ 7♥ 6♦ 5♣ 4♠', matchKey: 'straight' },
  { rank: 7, name: 'Three of a Kind', desc: '3 cards of same rank', example: '7♠ 7♥ 7♦ K♣ 2♠', matchKey: 'three of a kind' },
  { rank: 8, name: 'Two Pair', desc: '2 different pairs', example: 'A♠ A♥ 9♦ 9♣ 3♠', matchKey: 'two pair' },
  { rank: 9, name: 'Pair', desc: '2 cards of same rank', example: 'K♠ K♦ 8♥ 5♣ 2♠', matchKey: 'pair' },
  { rank: 10, name: 'High Card', desc: 'No match — highest wins', example: 'A♠ J♥ 8♦ 5♣ 3♠', matchKey: 'high' },
];

const STREETS = [
  { id: 'preflop', label: 'Preflop', sub: '2 hole' },
  { id: 'flop', label: 'Flop', sub: '3 board' },
  { id: 'turn', label: 'Turn', sub: '+1 board' },
  { id: 'river', label: 'River', sub: '+1 board' },
  { id: 'showdown', label: 'Showdown', sub: 'Best 5' },
];

function matchCurrentRank(currentHandName?: string): number | null {
  if (!currentHandName) return null;
  const lower = currentHandName.toLowerCase();
  // Check exact compound names first so "royal flush" isn't shadowed by "flush", etc.
  for (const row of HAND_RANKINGS) {
    if (lower.includes(row.matchKey)) return row.rank;
  }
  return null;
}

function normalizePhaseToStreet(phase?: string): string | null {
  if (!phase) return null;
  if (phase.includes('hero_cards') || phase === 'preflop') return 'preflop';
  if (phase.includes('flop')) return 'flop';
  if (phase.includes('turn')) return 'turn';
  if (phase.includes('river')) return 'river';
  if (phase === 'showdown') return 'showdown';
  return null;
}

export function PokerRulesPanel({ phase, currentHandName }: PokerRulesPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const activeRank = matchCurrentRank(currentHandName);
  const activeStreet = normalizePhaseToStreet(phase);

  return (
    <section className="rounded-2xl border border-emerald-500/30 bg-[#0f1821] p-3.5 space-y-3">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
          <BookOpen className="w-4 h-4" />
          Texas Hold’em Quick Rules
        </div>
        <span className="text-slate-400 hover:text-slate-200">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 text-[11px]">
          {/* Goal & Hand Flow */}
          <div className="space-y-2">
            <p className="text-slate-300 leading-snug">
              <strong className="text-white">Goal:</strong> Make the best{' '}
              <strong className="text-emerald-300">5-card hand</strong> using your 2 private cards + 5 shared board cards.
            </p>
            <div className="grid grid-cols-5 gap-1">
              {STREETS.map((s) => {
                const isActive = activeStreet === s.id;
                return (
                  <div
                    key={s.id}
                    className={`rounded-lg px-1 py-1.5 text-center border transition ${
                      isActive
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                        : 'bg-slate-900/70 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="font-semibold text-[10px] leading-tight">{s.label}</div>
                    <div className="text-[9px] font-mono opacity-80 leading-tight mt-0.5">{s.sub}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Hand Rankings Ladder */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              <span>Hand Rankings (Best → Lowest)</span>
              {currentHandName && (
                <span className="text-emerald-300 font-mono normal-case truncate max-w-[140px]">
                  You: {currentHandName}
                </span>
              )}
            </div>
            <div className="space-y-0.5">
              {HAND_RANKINGS.map((row) => {
                const isYou = activeRank === row.rank;
                return (
                  <div
                    key={row.rank}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded-md border transition ${
                      isYou
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-white'
                        : 'bg-slate-950/55 border-slate-800/70 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[10px] text-slate-500 w-3.5 shrink-0">
                        {row.rank}.
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`font-semibold truncate ${isYou ? 'text-emerald-200' : 'text-slate-100'}`}>
                            {row.name}
                          </span>
                          {isYou && (
                            <span className="px-1 py-px rounded text-[9px] font-bold bg-emerald-400 text-slate-950">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-tight">{row.desc}</div>
                      </div>
                    </div>
                    <span className="font-mono text-[9.5px] text-slate-400 shrink-0 hidden sm:inline">
                      {row.example}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Actions & Key Terms */}
          <div className="space-y-1.5 border-t border-slate-800/90 pt-2.5 text-[10.5px] leading-snug text-slate-300">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Actions &amp; Key Terms
            </div>
            <div className="grid grid-cols-1 gap-1">
              <div>
                <strong className="text-white">Check:</strong> Stay in for $0 (only if nobody bet yet).
              </div>
              <div>
                <strong className="text-white">Call:</strong> Match the current bet to see the next card.
              </div>
              <div>
                <strong className="text-white">Bet / Raise:</strong> Add chips to build the pot or pressure folds.
              </div>
              <div>
                <strong className="text-white">Fold:</strong> Give up your cards and forfeit this pot.
              </div>
              <div>
                <strong className="text-white">All-In:</strong> Put your entire remaining stack in the pot.
              </div>
              <div className="pt-1 border-t border-slate-800/70 text-slate-400">
                <strong className="text-amber-300">Blinds (SB/BB):</strong> Forced starter bets.{' '}
                <strong className="text-amber-300">Button D:</strong> Acts last after flop (best seat!).{' '}
                <strong className="text-amber-300">Pot Odds:</strong> Call price ÷ new pot total.
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
