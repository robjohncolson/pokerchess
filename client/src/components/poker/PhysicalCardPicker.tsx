import { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Layers, RotateCcw, X } from 'lucide-react';
import type { CardCode, PokerPhase, Rank, Suit } from '../../../../shared/types';
import { PlayingCard } from './PlayingCard';

const RANKS: Rank[] = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SUITS: { id: Suit; symbol: string; label: string; color: string }[] = [
  { id: 's', symbol: '♠', label: 'Spades', color: 'text-slate-200' },
  { id: 'h', symbol: '♥', label: 'Hearts', color: 'text-rose-400' },
  { id: 'd', symbol: '♦', label: 'Diamonds', color: 'text-sky-400' },
  { id: 'c', symbol: '♣', label: 'Clubs', color: 'text-emerald-400' },
];

interface PhysicalCardPickerProps {
  phase: PokerPhase;
  expectedCount: number;
  usedPhysicalCards: CardCode[];
  fourColor: boolean;
  onToggleFourColor: () => void;
  submitting: boolean;
  onSubmitCards: (payload: { cards?: CardCode[]; text?: string }) => Promise<void>;
}

function getPromptCopy(phase: PokerPhase, expected: number): { title: string; subtitle: string; example: string } {
  switch (phase) {
    case 'awaiting_hero_cards':
      return {
        title: 'Deal Your Physical Hole Cards',
        subtitle: `Deal ${expected} cards to yourself from your real deck and enter them here. Opponents get hidden virtual hands.`,
        example: 'As Kh',
      };
    case 'awaiting_flop':
      return {
        title: 'Deal the Physical Flop',
        subtitle: `Burn 1 card, deal ${expected} Flop cards on the table, and enter them below.`,
        example: 'Qd 9s 4c',
      };
    case 'awaiting_turn':
      return {
        title: 'Deal the Physical Turn',
        subtitle: `Burn 1 card and deal the Turn card (${expected} card).`,
        example: '7h',
      };
    case 'awaiting_river':
      return {
        title: 'Deal the Physical River',
        subtitle: `Burn 1 card and deal the final River card (${expected} card).`,
        example: '2c',
      };
    default:
      return { title: 'Enter Physical Cards', subtitle: `Select ${expected} cards.`, example: 'As' };
  }
}

export function PhysicalCardPicker({
  phase,
  expectedCount,
  usedPhysicalCards,
  fourColor,
  onToggleFourColor,
  submitting,
  onSubmitCards,
}: PhysicalCardPickerProps) {
  const [selected, setSelected] = useState<CardCode[]>([]);
  const [textInput, setTextInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const usedSet = new Set<CardCode>(usedPhysicalCards);
  const copy = getPromptCopy(phase, expectedCount);

  useEffect(() => {
    setSelected([]);
    setTextInput('');
    setError(null);
    inputRef.current?.focus();
  }, [phase, expectedCount]);

  const toggleCard = (card: CardCode) => {
    if (usedSet.has(card) || submitting) return;
    setError(null);
    if (selected.includes(card)) {
      setSelected(selected.filter((c) => c !== card));
    } else if (selected.length < expectedCount) {
      setSelected([...selected, card]);
    }
  };

  const handleConfirmGrid = async () => {
    if (selected.length !== expectedCount) {
      setError(`Pick ${expectedCount} card${expectedCount === 1 ? '' : 's'} first.`);
      return;
    }
    try {
      setError(null);
      await onSubmitCards({ cards: selected });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid cards.');
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) {
      if (selected.length === expectedCount) {
        await handleConfirmGrid();
      }
      return;
    }
    try {
      setError(null);
      await onSubmitCards({ text: textInput.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse cards.');
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-500/35 bg-[#0f1a19]/95 shadow-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm sm:text-base">
            <Layers className="w-4 h-4" />
            {copy.title}
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-200">
              {selected.length}/{expectedCount}
            </span>
          </div>
          <p className="text-xs text-slate-400">{copy.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onToggleFourColor}
          className="text-xs px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800 cursor-pointer"
        >
          {fourColor ? '4-Color Deck' : '2-Color Deck'}
        </button>
      </div>

      {/* Fast Keyboard Entry */}
      <form onSubmit={handleTextSubmit} className="flex flex-col sm:flex-row gap-2">
        <input
          ref={inputRef}
          type="text"
          value={textInput}
          onChange={(e) => {
            setTextInput(e.target.value);
            setError(null);
          }}
          placeholder={`Quick type e.g. "${copy.example}" and press Enter`}
          disabled={submitting}
          className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950/90 border border-slate-700 focus:border-emerald-400 focus:outline-none text-sm font-mono text-white placeholder:text-slate-500"
        />
        <button
          type="submit"
          disabled={submitting}
          className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition cursor-pointer"
        >
          <CornerDownLeft className="w-4 h-4" />
          {submitting ? 'Applying…' : 'Confirm Cards'}
        </button>
      </form>

      {/* Selected Card Tray */}
      {selected.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-slate-400">Selected:</span>
          {selected.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => toggleCard(c)}
              className="relative group cursor-pointer"
              title="Remove card"
            >
              <PlayingCard card={c} size="sm" fourColor={fourColor} />
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                <X className="w-2.5 h-2.5" />
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSelected([])}
            className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1 ml-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Clear
          </button>
          {selected.length === expectedCount && (
            <button
              type="button"
              onClick={handleConfirmGrid}
              disabled={submitting}
              className="ml-auto px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-medium cursor-pointer"
            >
              Deal Selected ({selected.join(' ')})
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      {/* 4x13 Visual Picker Grid */}
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[540px] space-y-1.5">
          {SUITS.map((suit) => (
            <div key={suit.id} className="grid grid-cols-[28px_repeat(13,minmax(0,1fr))] gap-1 items-center">
              <div className={`text-center text-base font-bold ${suit.color}`}>{suit.symbol}</div>
              {RANKS.map((rank) => {
                const code = `${rank}${suit.id}` as CardCode;
                const isUsed = usedSet.has(code);
                const isSelected = selected.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={isUsed || submitting}
                    onClick={() => toggleCard(code)}
                    className={`h-8 rounded-md text-xs font-mono font-semibold border transition cursor-pointer ${
                      isUsed
                        ? 'bg-slate-900/40 border-slate-800/70 text-slate-600 line-through cursor-not-allowed'
                        : isSelected
                        ? 'bg-emerald-500 border-emerald-300 text-slate-950 shadow-sm scale-[1.03]'
                        : 'bg-slate-900/80 border-slate-700/70 hover:border-emerald-400/60 hover:bg-slate-800 text-slate-200'
                    }`}
                  >
                    <span className={!isUsed && !isSelected ? suit.color : ''}>
                      {rank === 'T' ? '10' : rank}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
