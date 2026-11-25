import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { computeStats } from '@muscle-dad/shared';
import { prefs } from '../../lib/prefs';
import InsightsPage from './InsightsPage';

const muscles = [
  { slug: 'chest', name: 'Chest' },
  { slug: 'back', name: 'Back' },
  { slug: 'core', name: 'Core' },
];
const week = [['chest', 'back'], [], [], ['chest'], [], [], []];
const stats = computeStats({
  today: '2026-11-25',
  windowDays: 28,
  muscles,
  planVersions: [{ effectiveFrom: '2026-01-01', days: week }],
  logs: ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].map((date) => ({
    date,
    excused: false,
    muscles: ['chest'],
  })),
});

function renderPage() {
  const qc = new QueryClient();
  qc.setQueryData(['stats', 28], stats);
  qc.setQueryData(['plan'], {
    today: '2026-11-25',
    plan: {
      versionId: '00000000-0000-4000-8000-000000000000',
      effectiveFrom: '2026-01-01',
      createdAt: '',
      days: week,
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <InsightsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => prefs.set({ dadVoice: true }));

describe('InsightsPage (acceptance 16)', () => {
  it('Dad voice: every joke sits beside the real number', () => {
    prefs.set({ dadVoice: true });
    renderPage();
    const back = screen
      .getAllByText('Back', { selector: 'span' })
      .at(-1)
      ?.closest('li') as HTMLElement;
    expect(within(back).getByText('Dad is disappointed')).toBeInTheDocument();
    expect(within(back).getByText(/0% · 0 of 4 sessions/)).toBeInTheDocument();
    const chest = screen
      .getAllByText('Chest', { selector: 'span' })
      .at(-1)
      ?.closest('li') as HTMLElement;
    // Mondays + Thursdays: 4 of 8 -> 50%, slipping
    expect(within(chest).getByText('Dad noticed')).toBeInTheDocument();
    expect(within(chest).getByText(/50% · 4 of 8 sessions/)).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Back hit rate' })).toHaveAttribute(
      'aria-valuetext',
      '0%, 0 of 4 planned sessions',
    );
    expect(screen.getByText(/Dad wasn’t told about this one/)).toBeInTheDocument();
  });

  it('plain voice: no Dad copy anywhere, numbers unchanged', () => {
    prefs.set({ dadVoice: false });
    const { container } = renderPage();
    expect(container.textContent).not.toMatch(/\bDad\b/);
    expect(screen.getByText('Missed too often')).toBeInTheDocument();
    expect(screen.getByText('Not in your plan')).toBeInTheDocument();
    expect(screen.getByText(/0% · 0 of 4 sessions/)).toBeInTheDocument();
  });
});
