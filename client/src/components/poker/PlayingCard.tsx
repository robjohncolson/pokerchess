import type { CardCode, Suit } from '../../../../shared/types';

interface PlayingCardProps {
  card: CardCode | null; // null = face-down card back
  size?: 'sm' | 'md' | 'lg';
  fourColor?: boolean;
  className?: string;
}

const SUIT_SYMBOL: Record<Suit, string> = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
};

function suitColorClass(suit: Suit, fourColor: boolean): string {
  if (suit === 'h') return 'text-rose-600';
  if (suit === 'd') return fourColor ? 'text-blue-600' : 'text-rose-600';
  if (suit === 'c') return fourColor ? 'text-emerald-700' : 'text-slate-900';
  return 'text-slate-900';
}

export function PlayingCard({
  card,
  size = 'md',
  fourColor = true,
  className = '',
}: PlayingCardProps) {
  const sizeClasses =
    size === 'sm'
      ? 'w-9 h-13 text-xs rounded-md'
      : size === 'lg'
      ? 'w-16 h-23 text-lg rounded-xl'
      : 'w-12 h-17 text-sm rounded-lg';

  if (!card) {
    return (
      <div
        className={`${sizeClasses} border border-slate-400/40 bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900 shadow-md flex items-center justify-center relative overflow-hidden ${className}`}
      >
        <div className="absolute inset-1 rounded border border-emerald-400/25 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.16),transparent_70%)]" />
        <div className="w-2.5 h-2.5 rotate-45 border border-emerald-400/40" />
      </div>
    );
  }

  const rank = card[0] === 'T' ? '10' : card[0];
  const suit = card[1] as Suit;
  const colorCls = suitColorClass(suit, fourColor);

  return (
    <div
      className={`${sizeClasses} ${colorCls} bg-gradient-to-b from-white to-slate-100 border border-slate-300 shadow-md flex flex-col justify-between p-1 font-bold select-none animate-card-in ${className}`}
    >
      <div className="leading-none flex items-center gap-0.5">
        <span className={size === 'sm' ? 'text-[11px]' : 'text-xs'}>{rank}</span>
        <span className={size === 'sm' ? 'text-[9px]' : 'text-[11px]'}>{SUIT_SYMBOL[suit]}</span>
      </div>
      <div className={`self-center leading-none ${size === 'sm' ? 'text-base' : size === 'lg' ? 'text-3xl' : 'text-2xl'}`}>
        {SUIT_SYMBOL[suit]}
      </div>
      <div className="self-end rotate-180 leading-none flex items-center gap-0.5 opacity-80">
        <span className={size === 'sm' ? 'text-[10px]' : 'text-[11px]'}>{rank}</span>
      </div>
    </div>
  );
}
