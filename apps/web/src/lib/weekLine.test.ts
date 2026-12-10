import { describe, expect, it } from 'vitest';
import type { DayEntry } from '@muscle-dad/shared';
import { smoothPath, weekLine } from './weekLine';

// Thursday; the week starts Monday 2026-12-07.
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

  it('climbs with every training day done, from the floor before Monday', () => {
    // Training days up to today: Mon, Tue, Thu (Sat is later); Wed rest.
    const w = weekLine(
      [
        day('2026-12-07', ['chest'], ['chest']),
        day('2026-12-08', ['back'], ['back']),
        day('2026-12-09', []),
        day('2026-12-10', ['legs'], ['legs']),
        day('2026-12-12', ['core']),
      ],
      TODAY,
    );
    expect(values(w)).toEqual([0, 0.333, 0.667, 0.667, 1]);
    expect(w.onTrack).toBe(true);
    expect(w.completeDays).toBe(3);
  });

  it('never dips for today before anything is logged', () => {
    const w = weekLine(
      [
        day('2026-12-07', ['chest'], ['chest']),
        day('2026-12-08', ['back'], ['back']),
        day('2026-12-10', ['legs']),
        day('2026-12-11', ['core']),
      ],
      TODAY,
    );
    // Mon, Tue and today count: two thirds up, waiting for today to peak.
    expect(values(w)).toEqual([0, 0.333, 0.667, 0.667, 0.667]);
    expect(w.trainingDays).toBe(2);
    expect(w.onTrack).toBe(true);
  });

  it('lifts partly for a partial day and dips only for a day with nothing logged', () => {
    const w = weekLine(
      [
        day('2026-12-07', ['chest', 'back'], ['chest', 'back']),
        day('2026-12-08', ['legs', 'core'], ['legs']),
        day('2026-12-09', ['back']),
        day('2026-12-10', ['legs']),
      ],
      TODAY,
    );
    // step = 1/4: +0.25, +0.125, -0.125 (miss), today held.
    expect(values(w)).toEqual([0, 0.25, 0.375, 0.25, 0.25]);
    expect(w.onTrack).toBe(false);
  });

  it('holds through rest and excused days', () => {
    const w = weekLine(
      [
        day('2026-12-07', ['chest'], ['chest']),
        day('2026-12-08', []),
        day('2026-12-09', ['back'], [], true),
        day('2026-12-10', ['back']),
      ],
      TODAY,
    );
    expect(values(w)).toEqual([0, 0.5, 0.5, 0.5, 0.5]);
  });

  it('is on track only after two full days with nothing half done', () => {
    const one = weekLine([day('2026-12-07', ['a'], ['a']), day('2026-12-08', ['b'])], '2026-12-08');
    expect(one.onTrack).toBe(false);
    const partialToday = weekLine(
      [
        day('2026-12-07', ['a'], ['a']),
        day('2026-12-08', ['b'], ['b']),
        day('2026-12-09', ['a', 'b'], ['a']),
      ],
      '2026-12-09',
    );
    expect(partialToday.onTrack).toBe(true);
  });

  it('stays within 0..1 and draws nothing without training days', () => {
    const misses = weekLine(
      [day('2026-12-07', ['a']), day('2026-12-08', ['a']), day('2026-12-09', ['a'])],
      TODAY,
    );
    expect(Math.min(...values(misses))).toBe(0);
    expect(weekLine([day('2026-12-07', [])], '2026-12-07').points).toEqual([]);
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
