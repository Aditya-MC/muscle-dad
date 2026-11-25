import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_NOTIFICATION_SETTINGS } from '@muscle-dad/shared';
import { ToastProvider } from '../../components/Toast';
import { RemindersSettings } from './RemindersSettings';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

function renderIt() {
  const qc = new QueryClient();
  qc.setQueryData(['notification-settings'], DEFAULT_NOTIFICATION_SETTINGS);
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <RemindersSettings />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RemindersSettings (acceptance 12)', () => {
  it('in an iOS browser tab shows the install guide instead of a permission prompt', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA);
    const requestPermission = vi.fn();
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    renderIt();
    expect(screen.getByText(/Tap Share, then Add to Home Screen/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enable reminders' })).not.toBeInTheDocument();
    expect(requestPermission).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('explains when the browser has no push support', () => {
    renderIt(); // jsdom has no PushManager
    expect(
      screen.getByText(/support push notifications|can’t do push notifications/),
    ).toBeInTheDocument();
  });

  it('offers a tap-triggered enable button when supported (never prompts on load)', () => {
    const requestPermission = vi.fn();
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    vi.stubGlobal('PushManager', function PushManager() {});
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {} });
    renderIt();
    expect(screen.getByRole('button', { name: 'Enable reminders' })).toBeEnabled();
    expect(requestPermission).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  });
});
