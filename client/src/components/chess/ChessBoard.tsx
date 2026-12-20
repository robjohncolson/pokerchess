import { useMemo, useState } from 'react';

interface LegalMove {
  from: string;
  to: string;
  san: string;
  promotion?: string;
}

interface ChessBoardProps {
  fen: string;
  heroColor: 'w' | 'b';
  flipped: boolean;
  interactive: boolean;
  inCheck: boolean;
  lastMove: { from: string; to: string } | null;
  legalMoves: LegalMove[];
  onMove: (from: string, to: string, promotion?: string) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

// Clean crisp SVG chess piece glyphs (Staunton silhouette, universally sharp on any OS)
const PIECE_GLYPHS: Record<string, string> = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
};

function parseFenBoard(fen: string): Map<string, { color: 'w' | 'b'; type: string }> {
  const map = new Map<string, { color: 'w' | 'b'; type: string }>();
  const placement = fen.split(' ')[0] ?? '';
  const rows = placement.split('/');
  for (let r = 0; r < 8; r++) {
    const rowStr = rows[r] ?? '';
    let c = 0;
    for (const ch of rowStr) {
      if (/[1-8]/.test(ch)) {
        c += Number(ch);
      } else {
        const sq = `${FILES[c]}${RANKS[r]}`;
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        map.set(sq, { color, type: ch.toUpperCase() });
        c++;
      }
    }
  }
  return map;
}

function ChessPieceSvg({ color, type }: { color: 'w' | 'b'; type: string }) {
  const glyph = PIECE_GLYPHS[`${color}${type}`] ?? '';
  const isWhite = color === 'w';
  // Use filled dark glyph shapes for both colors with crisp stroke/fill contrast
  const filledGlyph = PIECE_GLYPHS[`b${type}`] ?? glyph;
  return (
    <svg viewBox="0 0 100 100" className="w-[82%] h-[82%] select-none pointer-events-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]">
      <text
        x="50"
        y="74"
        textAnchor="middle"
        fontSize="78"
        fontFamily="'Segoe UI Symbol', 'Noto Sans Symbols 2', 'Apple Symbols', serif"
        fill={isWhite ? '#f8fafc' : '#111827'}
        stroke={isWhite ? '#0f172a' : '#f1f5f9'}
        strokeWidth={isWhite ? '3.5' : '2.2'}
        paintOrder="stroke fill"
      >
        {filledGlyph}
      </text>
    </svg>
  );
}

export function ChessBoard({
  fen,
  heroColor,
  flipped,
  interactive,
  inCheck,
  lastMove,
  legalMoves,
  onMove,
}: ChessBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(null);

  const pieces = useMemo(() => parseFenBoard(fen), [fen]);
  const turnColor = (fen.split(' ')[1] as 'w' | 'b') ?? 'w';

  const displayRanks = flipped ? [...RANKS].reverse() : RANKS;
  const displayFiles = flipped ? [...FILES].reverse() : FILES;

  const legalTargets = useMemo(() => {
    const src = selected ?? dragFrom;
    if (!src) return new Set<string>();
    return new Set(legalMoves.filter((m) => m.from === src).map((m) => m.to));
  }, [selected, dragFrom, legalMoves]);

  const checkKingSq = useMemo(() => {
    if (!inCheck) return null;
    for (const [sq, p] of pieces.entries()) {
      if (p.type === 'K' && p.color === turnColor) return sq;
    }
    return null;
  }, [inCheck, pieces, turnColor]);

  const attemptMove = (from: string, to: string) => {
    const matching = legalMoves.filter((m) => m.from === from && m.to === to);
    if (matching.length === 0) return false;
    if (matching.some((m) => Boolean(m.promotion))) {
      setPendingPromotion({ from, to });
      return true;
    }
    onMove(from, to);
    setSelected(null);
    return true;
  };

  const handleSquareClick = (sq: string) => {
    if (!interactive) return;
    if (selected) {
      if (sq === selected) {
        setSelected(null);
        return;
      }
      if (attemptMove(selected, sq)) return;
    }
    const piece = pieces.get(sq);
    if (piece && piece.color === heroColor) {
      setSelected(sq);
    } else {
      setSelected(null);
    }
  };

  return (
    <div className="relative w-full max-w-[540px] aspect-square select-none">
      <div className="w-full h-full grid grid-cols-8 grid-rows-8 rounded-2xl overflow-hidden border-[6px] border-[#261f1a] shadow-[0_20px_50px_rgba(0,0,0,0.55)]">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, fIdx) => {
            const sq = `${file}${rank}`;
            const isLight = (FILES.indexOf(file) + RANKS.indexOf(rank)) % 2 === 0;
            const piece = pieces.get(sq);
            const isSelected = selected === sq;
            const isLast = lastMove?.from === sq || lastMove?.to === sq;
            const isTarget = legalTargets.has(sq);
            const isCheck = checkKingSq === sq;
            const canDrag = interactive && piece?.color === heroColor;

            let bg = isLight ? 'bg-[#d9c7a7]' : 'bg-[#7c5c43]';
            if (isLast) bg = isLight ? 'bg-[#e2c76b]' : 'bg-[#a98b34]';
            if (isSelected) bg = 'bg-amber-400/90';
            if (isCheck) bg = 'bg-rose-500/85';

            return (
              <div
                key={sq}
                onClick={() => handleSquareClick(sq)}
                onDragOver={(e) => {
                  if (interactive) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = e.dataTransfer.getData('text/plain') || dragFrom;
                  setDragFrom(null);
                  if (from && from !== sq) {
                    attemptMove(from, sq);
                  }
                }}
                className={`relative flex items-center justify-center transition-colors ${bg} ${
                  interactive && (piece?.color === heroColor || isTarget) ? 'cursor-pointer' : ''
                }`}
              >
                {/* Coordinates */}
                {fIdx === 0 && (
                  <span
                    className={`absolute top-0.5 left-1 text-[11px] font-bold leading-none ${
                      isLight ? 'text-[#6c4f38]' : 'text-[#efe4d0]'
                    }`}
                  >
                    {rank}
                  </span>
                )}
                {rIdx === 7 && (
                  <span
                    className={`absolute bottom-0.5 right-1 text-[11px] font-bold leading-none ${
                      isLight ? 'text-[#6c4f38]' : 'text-[#efe4d0]'
                    }`}
                  >
                    {file}
                  </span>
                )}

                {/* Legal move indicator — unmistakable for tap-to-move */}
                {isTarget && !piece && (
                  <span className="w-[34%] h-[34%] rounded-full bg-emerald-400/80 ring-2 ring-emerald-950/60 shadow pointer-events-none" />
                )}
                {isTarget && piece && (
                  <span className="absolute inset-1 rounded-full border-[5px] border-emerald-400/90 shadow pointer-events-none" />
                )}

                {/* Piece */}
                {piece && (
                  <div
                    draggable={canDrag}
                    onDragStart={(e) => {
                      if (!canDrag) return;
                      e.dataTransfer.setData('text/plain', sq);
                      setDragFrom(sq);
                      setSelected(sq);
                    }}
                    onDragEnd={() => setDragFrom(null)}
                    className={`w-full h-full flex items-center justify-center ${
                      canDrag ? 'active:scale-105 transition-transform' : ''
                    }`}
                  >
                    <ChessPieceSvg color={piece.color} type={piece.type} />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Promotion Modal */}
      {pendingPromotion && (
        <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm rounded-2xl flex items-center justify-center z-20">
          <div className="rounded-2xl border border-amber-400/45 bg-slate-900 p-4 shadow-2xl space-y-3 text-center">
            <div className="text-sm font-semibold text-amber-200">Promote pawn to:</div>
            <div className="flex gap-2">
              {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                <button
                  key={promo}
                  type="button"
                  onClick={() => {
                    onMove(pendingPromotion.from, pendingPromotion.to, promo);
                    setPendingPromotion(null);
                    setSelected(null);
                  }}
                  className="w-14 h-14 rounded-xl bg-slate-800 hover:bg-amber-500/30 border border-slate-700 hover:border-amber-400 flex items-center justify-center cursor-pointer"
                >
                  <ChessPieceSvg color={heroColor} type={promo.toUpperCase()} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
