import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BottomSheet } from './BottomSheet';
import { MuscleToggle } from './MuscleToggle';

describe('MuscleToggle', () => {
  it('is a real toggle button with aria-pressed and a text state', async () => {
    const onToggle = vi.fn();
    const { rerender } = render(<MuscleToggle name="Chest" done={false} onToggle={onToggle} />);
    const btn = screen.getByRole('button', { name: /Chest/ });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn).toHaveTextContent('Not yet');
    await userEvent.click(btn);
    expect(onToggle).toHaveBeenCalledOnce();
    rerender(<MuscleToggle name="Chest" done onToggle={onToggle} />);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveTextContent('Done');
  });
});

function SheetHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open sheet</button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Monday">
        <button>Inside one</button>
        <button>Inside two</button>
      </BottomSheet>
    </>
  );
}

describe('BottomSheet', () => {
  it('is a modal dialog that traps focus, closes on Escape and restores focus', async () => {
    render(<SheetHarness />);
    const opener = screen.getByRole('button', { name: 'Open sheet' });
    await userEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Monday' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(document.body.style.overflow).toBe('hidden');
    // First focusable element is focused; Tab cycles inside.
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('closes on backdrop tap', async () => {
    render(<SheetHarness />);
    await userEvent.click(screen.getByRole('button', { name: 'Open sheet' }));
    await userEvent.click(screen.getByTestId('sheet-backdrop'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
