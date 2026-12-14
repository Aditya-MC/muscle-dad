import { describe, expect, it } from 'vitest';
import type { DayEntry } from '@muscle-dad/shared';
import { smoothPath, weekLine } from './weekLine';

// Thursday; the line covers Fri 2026-12-04 .. Thu 2026-12-10.
const TODAY = '2026-12-10';
const day = (
  date: string,
  planned: string[],
  muscles: string[] = [],
  excused = false,
): DayEntry => ({
  date,
  planned,
  muscles,
  excused,
  exercises: [],
  extras: [],
  note: null,
  logged: muscles.length > 0 || excused,
  updatedAt: null,
});

describe('weekLine', () => {
  const values = (w: ReturnType<typeof weekLine>) => w.points.map((p) => +p.value.toFixed(3));

  it('covers the last 7 days, oldest on the left and today on the right', () => {
    const w = weekLine([day('2026-12-07', ['chest'], ['chest'])], TODAY);
    expect(w.points.map((p) => p.date)).toEqual([
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
    ]);
  });

  it('goes up for days done, down for misses and sits in the middle for rest', () => {
    const w = weekLine(
      [
        day('2026-12-04', ['chest'], ['chest']),
        day('2026-12-05', ['back']),
        day('2026-12-06', []),
        day('2026-12-07', ['legs', 'core'], ['legs']),
        day('2026-12-08', ['chest'], ['chest']),
        day('2026-12-09', ['back'], [], true),
        day('2026-12-10', ['legs']),
      ],
      TODAY,
    );
    // done, missed, rest, half, done, excused, today pending.
    expect(values(w)).toEqual([1, -1, 0, 0, 1, 0, 0]);
    expect(w.trainingDays).toBe(4);
    expect(w.completeDays).toBe(2);
    expect(w.onTrack).toBe(false);
  });

  it('never dips for today: pending sits in the middle, partial only goes up', () => {
    const pending = weekLine([day('2026-12-10', ['a', 'b'])], TODAY);
    expect(pending.points.at(-1)?.value).toBe(0);
    expect(pending.trainingDays).toBe(0);
    const partial = weekLine([day('2026-12-10', ['a', 'b'], ['a'])], TODAY);
    expect(partial.points.at(-1)?.value).toBe(0.5);
    expect(partial.trainingDays).toBe(1);
  });

  it('a week with no training done still shows its ups and downs', () => {
    const w = weekLine(
      [day('2026-12-07', ['a']), day('2026-12-08', []), day('2026-12-09', ['a'])],
      TODAY,
    );
    expect(values(w)).toEqual([0, 0, 0, -1, 0, -1, 0]);
  });

  it('is on track only after two full days with nothing short', () => {
    const two = weekLine(
      [day('2026-12-08', ['a'], ['a']), day('2026-12-09', ['b'], ['b']), day('2026-12-10', ['c'])],
      TODAY,
    );
    expect(two.onTrack).toBe(true);
    const one = weekLine([day('2026-12-09', ['a'], ['a']), day('2026-12-10', ['b'])], TODAY);
    expect(one.onTrack).toBe(false);
  });

  it('draws nothing without a training day in the window', () => {
    expect(weekLine([day('2026-12-09', [])], TODAY).points).toEqual([]);
    expect(weekLine([day('2026-12-01', ['a'], ['a'])], TODAY).points).toEqual([]);
    expect(weekLine([], TODAY).points).toEqual([]);
  });
});

describe('smoothPath', () => {
  it('passes through every point and never overshoots between them', () => {
    const pts = [
      { x: 0, y: 80 },
      { x: 10, y: 60 },
      { x: 20, y: 60 },
      { x: 30, y: 85 },
    ];
    const d = smoothPath(pts);
    expect(d.startsWith('M0,80')).toBe(true);
    expect(d.endsWith('30,85')).toBe(true);
    // Control points stay within the y range of their segment (no bulge past 60..85).
    const ys = [...d.matchAll(/C([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)/g)].flatMap((m) => [
      Number(m[2]),
      Number(m[4]),
    ]);
    for (const y of ys) {
      expect(y).toBeGreaterThanOrEqual(60 - 1e-9);
      expect(y).toBeLessThanOrEqual(85 + 1e-9);
    }
  });
});
