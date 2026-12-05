import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressRing } from './ProgressRing';

const ring = (value: number, max = 2) => (
  <ProgressRing
    value={value}
    max={max}
    label="Muscles done today"
    valueText={`${value} of ${max}`}
  />
);
const arc = () => screen.getByTestId('ring-arc');

describe('ProgressRing', () => {
  it('glows and flashes once when it reaches 100%', () => {
    const { rerender } = render(ring(1));
    expect(arc()).toHaveClass('md-ring-arc');
    expect(arc()).not.toHaveClass('md-ring-flash');

    rerender(ring(2));
    expect(arc()).toHaveClass('md-ring-complete');
    expect(arc()).toHaveClass('md-ring-flash');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '2 of 2');

    // Staying complete doesn't re-trigger: same element, no new flash.
    const flashed = arc();
    rerender(ring(2));
    expect(arc()).toBe(flashed);
  });

  it('does not flash when the day is already complete on open', () => {
    render(ring(2));
    expect(arc()).toHaveClass('md-ring-complete');
    expect(arc()).not.toHaveClass('md-ring-flash');
  });

  it('flashes again after dropping below 100% and completing again', () => {
    const { rerender } = render(ring(2));
    rerender(ring(1));
    expect(arc()).not.toHaveClass('md-ring-complete');
    rerender(ring(2));
    expect(arc()).toHaveClass('md-ring-flash');
  });
});
