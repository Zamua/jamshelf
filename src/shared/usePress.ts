import { useEffect, useRef } from 'react';

export const HOLD_MS = 450; // a press longer than this is a hold (the secondary action)

// The slice of an R3F pointer event a press needs (kept narrow so tests need no scene).
export interface PressEvent {
  readonly pointerId: number;
  readonly timeStamp: number;
  stopPropagation(): void;
}

export interface PressDown {
  readonly pointerId: number;
  readonly t: number;
}

// What a release does. R3F raycasts the pointerup again, so a release can land on a button that
// pointer never pressed (a fader drag drifting onto a stop button): only the pointer that pressed
// this button may act on it.
export function pressOutcome(down: PressDown | null, upPointerId: number, upT: number, canHold: boolean, holdMs = HOLD_MS): 'tap' | 'hold' | null {
  if (!down || down.pointerId !== upPointerId) return null;
  return canHold && upT - down.t > holdMs ? 'hold' : 'tap';
}

// Tap (and optional hold) handlers for a 3D button. A cancel (an iOS system gesture) aborts the
// press instead of firing it, and a press whose finger slid off and lifted elsewhere is forgotten.
export function usePress(tap: () => void, hold?: () => void, holdMs = HOLD_MS) {
  const down = useRef<PressDown | null>(null);
  const unlisten = useRef<(() => void) | null>(null);

  const clear = () => {
    unlisten.current?.();
    unlisten.current = null;
    down.current = null;
  };
  useEffect(() => clear, []);

  return {
    onPointerDown: (e: PressEvent) => {
      e.stopPropagation();
      clear();
      const press = { pointerId: e.pointerId, t: e.timeStamp };
      down.current = press;
      // runs after the mesh's own pointerup (window is last in the dispatch); deferred so a
      // release on this button is always seen first
      const lifted = (ev: PointerEvent) => {
        if (ev.pointerId !== press.pointerId) return;
        setTimeout(() => {
          if (down.current === press) clear();
        }, 0);
      };
      window.addEventListener('pointerup', lifted);
      window.addEventListener('pointercancel', lifted);
      unlisten.current = () => {
        window.removeEventListener('pointerup', lifted);
        window.removeEventListener('pointercancel', lifted);
      };
    },
    onPointerUp: (e: PressEvent) => {
      e.stopPropagation();
      const outcome = pressOutcome(down.current, e.pointerId, e.timeStamp, hold !== undefined, holdMs);
      clear();
      if (outcome === 'hold') hold?.();
      else if (outcome === 'tap') tap();
    },
    onPointerCancel: (e: PressEvent) => {
      e.stopPropagation();
      clear();
    },
  };
}
