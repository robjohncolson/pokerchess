import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  chooseArchetypeMove,
  detectOpponentThreats,
  getTopCandidates,
} from '../src/engines/chess/engine';
import { CHESS_ARCHETYPE_LIST } from '../../shared/archetypes';

describe('chess engine & archetypes', () => {
  it('spots immediate mate-in-1 as the top candidate', () => {
    // White Queen + King can mate Black on f7 (Scholar's mate pattern)
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const candidates = getTopCandidates(fen, 5, 2, 400);
    expect(candidates[0].san).toBe('Qxf7#');
    expect(candidates[0].evalCp).toBeGreaterThan(90000);
  });

  it('returns strictly legal moves for all 5 archetypes from starting position', () => {
    const startFen = new Chess().fen();
    const verifier = new Chess(startFen);
    const legalSans = new Set(verifier.moves());

    for (const arch of CHESS_ARCHETYPE_LIST) {
      const decision = chooseArchetypeMove(startFen, arch, arch === 'tilter' ? 70 : 10);
      expect(legalSans.has(decision.candidate.san)).toBe(true);
      expect(decision.candidates.length).toBeGreaterThan(0);
    }
  });

  it('detects high threat danger when mate-in-1 is threatened', () => {
    // Black to move, White threatens Qxf7#
    const fen = 'r1bqkb1r/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    const hint = detectOpponentThreats(fen);
    expect(hint.dangerLevel).toBe('high');
    expect(hint.threats.some((t) => t.includes('Qxf7#'))).toBe(true);
  });
});
