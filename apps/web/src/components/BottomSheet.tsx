import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '../shell/icons';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const SHEET_STATE = '__mdSheet';

/** Keeps the sheet above the on-screen keyboard (iOS doesn't resize the layout viewport). */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}

/**
 * Accessible bottom sheet: aria-modal dialog, focus trap, Escape and backdrop to close, focus
 * restored on close, body scroll lock, drag-to-dismiss, and the hardware/browser back button
 * closes the sheet before leaving the route.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [dragY, setDragY] = useState(0);
  const drag = useRef<{ startY: number; startT: number } | null>(null);
  const keyboardInset = useKeyboardInset();

  // History entry so "back" closes the sheet first.
  const activeRef = useRef(false);
  useEffect(() => {
    if (!open) return;
    activeRef.current = true;
    const hasMarker = () =>
      Boolean((window.history.state as Record<string, unknown> | null)?.[SHEET_STATE]);
    // StrictMode re-runs this effect; only push one entry.
    if (!hasMarker())
      window.history.pushState({ ...window.history.state, [SHEET_STATE]: true }, '');
    const onPop = () => {
      if (!hasMarker()) {
        activeRef.current = false;
        onCloseRef.current();
      }
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      activeRef.current = false;
      // Deferred: if the sheet was re-opened immediately (StrictMode remount), keep the entry.
      setTimeout(() => {
        if (!activeRef.current && hasMarker()) window.history.back();
      }, 0);
    };
  }, [open]);

  // Focus management, Escape, focus trap and scroll lock.
  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === 'Tab' && panel) {
        const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (items.length === 0) return;
        const firstEl = items[0];
        const lastEl = items[items.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl?.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      restoreRef.current?.focus?.();
      setDragY(0);
    };
  }, [open]);

  if (!open) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { startY: e.clientY, startT: performance.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setDragY(Math.max(0, e.clientY - drag.current.startY));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const dy = e.clientY - drag.current.startY;
    const velocity = dy / Math.max(1, performance.now() - drag.current.startT);
    drag.current = null;
    if (dy > 120 || velocity > 0.6) onClose();
    else setDragY(0);
  };

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/45"
        onClick={onClose}
        data-testid="sheet-backdrop"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{
          transform: dragY ? `translateY(${dragY}px)` : undefined,
          marginBottom: keyboardInset || undefined,
          transition: drag.current ? 'none' : 'transform 160ms ease-out',
        }}
        className="relative flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-[16px] border border-line bg-surface pb-safe outline-none md:rounded-[16px]"
      >
        <div
          className="flex cursor-grab touch-none flex-col items-center px-4 pb-2 pt-2"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <span aria-hidden="true" className="mb-2 h-1.5 w-10 rounded-full bg-line" />
          <div className="flex w-full items-center justify-between gap-2">
            <h2 id={titleId} className="text-2xl">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid h-11 w-11 place-items-center rounded-full active:bg-surface-2"
            >
              <CloseIcon className="h-6 w-6" />
            </button>
          </div>
        </div>
        <div className="scroll-contain overflow-y-auto px-4 pb-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
