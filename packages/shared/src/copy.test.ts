import { describe, expect, it } from 'vitest';
import { catalog, getCopy, listJoin, verdictLabel, type Voice } from './copy.js';
import { VERDICTS } from './verdicts.js';

/** Render every entry of a voice with sample args, so string rules can be checked. */
function renderAll(voice: Voice): Array<[string, string]> {
  const c = getCopy(voice);
  const sample = {
    muscles: ['Chest', 'Triceps'],
    muscle: 'Back',
    days: 9,
    count: 2,
    total: 3,
    percent: 42,
    streak: 4,
    date: '2026-11-25',
  };
  return Object.entries(c).map(([key, value]) => [
    key,
    typeof value === 'function' ? (value as (a: typeof sample) => string)(sample) : value,
  ]);
}

const BANNED = /\b(fat|lazy|weak|pathetic|ugly|loser|damn|hell|shit|crap|skinny|useless)\b/i;

describe('copy catalog', () => {
  it('has both a dad and a plain variant for every entry', () => {
    for (const [key, entry] of Object.entries(catalog)) {
      expect(entry, key).toHaveProperty('dad');
      expect(entry, key).toHaveProperty('plain');
    }
  });

  for (const voice of ['dad', 'plain'] as const) {
    describe(`${voice} voice`, () => {
      const rendered = renderAll(voice);

      it('has no empty strings', () => {
        for (const [key, text] of rendered) expect(text.trim(), key).not.toBe('');
      });

      it('uses typographic apostrophes and quotes', () => {
        for (const [key, text] of rendered) {
          expect(text, key).not.toMatch(/['"]/);
        }
      });

      it('never shouts in all caps', () => {
        for (const [key, text] of rendered) expect(text, key).not.toMatch(/\b[A-Z]{3,}\b/);
      });

      it('stays kind (no body shaming or profanity)', () => {
        for (const [key, text] of rendered) expect(text, key).not.toMatch(BANNED);
      });
    });
  }

  it('matches the starter copy', () => {
    const dad = getCopy('dad');
    const plain = getCopy('plain');
    expect(dad.restDay).toBe('Rest day. Dad says hydrate.');
    expect(dad.allDoneToday).toBe('That’s my champ.');
    expect(dad.emptyPlan).toBe('Dad needs to know your plan first.');
    expect(dad.wakingServer).toBe('Dad’s waking up. Give him a minute.');
    expect(dad.offline).toBe('No signal. Dad will remember this for you.');
    expect(dad.synced).toBe('Dad’s got it.');
    expect(dad.reminderBody({ muscles: ['Chest', 'Triceps'] })).toBe(
      'Chest and Triceps are on the schedule today, champ.',
    );
    expect(dad.neglectBody({ muscle: 'Back', days: 9 })).toBe(
      'Your back has been missing for 9 days. Dad noticed.',
    );
    expect(plain.reminderBody({ muscles: ['Chest'] })).toBe('Planned today: Chest.');
  });

  it('labels verdicts in both voices', () => {
    expect(verdictLabel('on_track', 'dad')).toBe('Dad is proud');
    expect(verdictLabel('on_track', 'plain')).toBe('On track');
    expect(verdictLabel('slipping', 'dad')).toBe('Dad noticed');
    expect(verdictLabel('missed', 'dad')).toBe('Dad is disappointed');
    expect(verdictLabel('missed', 'plain')).toBe('Missed too often');
    expect(verdictLabel('not_in_plan', 'dad')).toBe('Dad wasn’t told about this one');
    expect(verdictLabel('not_in_plan', 'plain')).toBe('Not in your plan');
    for (const v of VERDICTS) {
      expect(verdictLabel(v, 'plain')).not.toMatch(/dad/i);
    }
  });

  it('keeps numbers in jokes that carry them', () => {
    const dad = getCopy('dad');
    expect(dad.progressToday({ count: 2, total: 3 })).toContain('2 of 3');
    expect(dad.neglectBody({ muscle: 'Core', days: 1 })).toContain('1 day');
  });

  it('never mentions Dad in plain voice', () => {
    for (const [key, text] of renderAll('plain')) expect(text, key).not.toMatch(/\bdad\b/i);
  });
});

describe('listJoin', () => {
  it('joins naturally', () => {
    expect(listJoin([])).toBe('');
    expect(listJoin(['Chest'])).toBe('Chest');
    expect(listJoin(['Chest', 'Back'])).toBe('Chest and Back');
    expect(listJoin(['Chest', 'Back', 'Core'])).toBe('Chest, Back and Core');
  });
});
