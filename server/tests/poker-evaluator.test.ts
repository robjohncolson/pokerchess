import { describe, expect, it } from 'vitest';
import { analyzeDrawsAndTexture, evaluateHand } from '../src/engines/poker/evaluator';
import { estimateEquity, preflopHuEquity } from '../src/engines/poker/equity';
import { parseCardInput } from '../src/engines/poker/deck';

describe('poker deck parser & evaluator', () => {
  it('parses flexible physical card input', () => {
    const r1 = parseCardInput('As Kh');
    expect(r1.error).toBeUndefined();
    expect(r1.cards).toEqual(['As', 'Kh']);

    const r2 = parseCardInput('10s,jc,qd');
    expect(r2.cards).toEqual(['Ts', 'Jc', 'Qd']);

    const r3 = parseCardInput('ahkd');
    expect(r3.cards).toEqual(['Ah', 'Kd']);
  });

  it('ranks all core hand categories strictly in order', () => {
    const highCard = evaluateHand(['As', 'Kd', '9c', '6h', '3s']);
    const pair = evaluateHand(['As', 'Ad', '9c', '6h', '3s']);
    const twoPair = evaluateHand(['As', 'Ad', '9c', '9h', '3s']);
    const trips = evaluateHand(['As', 'Ad', 'Ac', '9h', '3s']);
    const wheel = evaluateHand(['As', '2d', '3c', '4h', '5s']);
    const sixStraight = evaluateHand(['6s', '5d', '4c', '3h', '2s']);
    const flush = evaluateHand(['As', 'Js', '9s', '5s', '2s']);
    const fullHouse = evaluateHand(['As', 'Ad', 'Ac', '9h', '9s']);
    const quads = evaluateHand(['As', 'Ad', 'Ac', 'Ah', '9s']);
    const straightFlush = evaluateHand(['9s', '8s', '7s', '6s', '5s']);
    const royalFlush = evaluateHand(['As', 'Ks', 'Qs', 'Js', 'Ts']);

    expect(pair.score).toBeGreaterThan(highCard.score);
    expect(twoPair.score).toBeGreaterThan(pair.score);
    expect(trips.score).toBeGreaterThan(twoPair.score);
    expect(wheel.categoryName).toBe('Straight');
    expect(wheel.score).toBeGreaterThan(trips.score);
    expect(sixStraight.score).toBeGreaterThan(wheel.score);
    expect(flush.score).toBeGreaterThan(sixStraight.score);
    expect(fullHouse.score).toBeGreaterThan(flush.score);
    expect(quads.score).toBeGreaterThan(fullHouse.score);
    expect(straightFlush.score).toBeGreaterThan(quads.score);
    expect(royalFlush.score).toBeGreaterThan(straightFlush.score);
    expect(royalFlush.categoryName).toBe('Royal Flush');
  });

  it('breaks ties with exact kickers and detects split pots', () => {
    const ak = evaluateHand(['As', 'Kh', 'Qd', '9c', '2s']);
    const aq = evaluateHand(['Ad', 'Qc', 'Qs', '9h', '2c']); // pair of Qs
    const pairAk = evaluateHand(['As', 'Ad', 'Kh', '9c', '2s']);
    const pairAq = evaluateHand(['Ac', 'Ah', 'Qd', '9h', '2c']);
    const tiedA = evaluateHand(['As', 'Kh', 'Jd', '9c', '2s', '3h', '4d']);
    const tiedB = evaluateHand(['Ac', 'Kd', 'Jh', '9s', '2c', '3d', '4s']);

    expect(aq.score).toBeGreaterThan(ak.score);
    expect(pairAk.score).toBeGreaterThan(pairAq.score);
    expect(tiedA.score).toBe(tiedB.score);
  });

  it('detects flush draw, OESD, and board texture', () => {
    const report = analyzeDrawsAndTexture(['Ah', 'Kh'], ['Qh', 'Jh', '2c']);
    expect(report.hasFlushDraw).toBe(true);
    expect(report.draws).toContain('Flush Draw');
    expect(report.boardTexture).toBe('wet');

    const oesdReport = analyzeDrawsAndTexture(['9s', '8d'], ['7c', '6h', '2s']);
    expect(oesdReport.hasOesd).toBe(true);
  });

  it('computes accurate 169-hand preflop HU equity and Plackett-Luce multi-way scaling', () => {
    const aa = preflopHuEquity(['As', 'Ad']);
    const kk = preflopHuEquity(['Ks', 'Kh']);
    const ako = preflopHuEquity(['As', 'Kd']);
    const ato = preflopHuEquity(['As', 'Td']);
    const k7o = preflopHuEquity(['Ks', '7d']);
    const q7o = preflopHuEquity(['Qs', '7d']);
    const h72o = preflopHuEquity(['7s', '2d']);
    const h32o = preflopHuEquity(['3s', '2d']);

    expect(aa).toBeGreaterThan(kk);
    expect(kk).toBeGreaterThan(ako);
    expect(ako).toBeGreaterThan(ato);
    expect(ato).toBeGreaterThan(k7o);
    expect(k7o).toBeGreaterThan(q7o);
    expect(q7o).toBeGreaterThan(h72o);
    expect(h72o).toBeGreaterThan(h32o);

    expect(ato).toBeGreaterThanOrEqual(0.6);
    expect(k7o).toBeGreaterThanOrEqual(0.54);
    expect(h32o).toBeLessThanOrEqual(0.34);

    expect(estimateEquity(['As', 'Ad'], [], 1, 0)).toBeGreaterThan(
      estimateEquity(['As', 'Ad'], [], 3, 0)
    );
  });
});
