// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { pressOutcome, usePress, HOLD_MS } from '../usePress';

const ev = (pointerId: number, timeStamp: number) => ({ pointerId, timeStamp, stopPropagation: () => {} });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('pressOutcome', () => {
  it('a release by the pressing pointer is a tap, or a hold when long enough', () => {
    expect(pressOutcome({ pointerId: 1, t: 0 }, 1, 100, true)).toBe('tap');
    expect(pressOutcome({ pointerId: 1, t: 0 }, 1, HOLD_MS + 1, true)).toBe('hold');
    expect(pressOutcome({ pointerId: 1, t: 0 }, 1, HOLD_MS + 1, false)).toBe('tap');
  });

  it('a release with no press, or by another pointer, does nothing', () => {
    expect(pressOutcome(null, 1, 5000, true)).toBeNull();
    expect(pressOutcome({ pointerId: 1, t: 0 }, 2, 5000, true)).toBeNull();
  });
});

function setup() {
  const tap = vi.fn();
  const hold = vi.fn();
  const { result } = renderHook(() => usePress(tap, hold));
  return { press: () => result.current, tap, hold };
}

describe('usePress', () => {
  it('a press and release taps; a long one holds', () => {
    const { press, tap, hold } = setup();
    press().onPointerDown(ev(1, 0));
    press().onPointerUp(ev(1, 100));
    expect(tap).toHaveBeenCalledTimes(1);
    press().onPointerDown(ev(1, 1000));
    press().onPointerUp(ev(1, 1000 + HOLD_MS + 50));
    expect(hold).toHaveBeenCalledTimes(1);
  });

  it('a release that drifted onto the button from elsewhere does nothing', () => {
    const { press, tap, hold } = setup();
    press().onPointerUp(ev(1, 5000));
    expect(tap).not.toHaveBeenCalled();
    expect(hold).not.toHaveBeenCalled();
  });

  it('a cancel aborts the press', () => {
    const { press, tap, hold } = setup();
    press().onPointerDown(ev(3, 0));
    press().onPointerCancel(ev(3, 600));
    press().onPointerUp(ev(3, 700));
    expect(tap).not.toHaveBeenCalled();
    expect(hold).not.toHaveBeenCalled();
  });

  it('a press that slid off and lifted elsewhere is forgotten', () => {
    vi.useFakeTimers();
    const { press, tap, hold } = setup();
    press().onPointerDown(ev(1, 0));
    window.dispatchEvent(Object.assign(new MouseEvent('pointerup'), { pointerId: 1 }));
    vi.runAllTimers();
    press().onPointerUp(ev(1, 2000)); // a later drag with the same mouse pointer ends here
    expect(tap).not.toHaveBeenCalled();
    expect(hold).not.toHaveBeenCalled();
  });

  it('a second finger lifting elsewhere does not forget the press', () => {
    vi.useFakeTimers();
    const { press, tap } = setup();
    press().onPointerDown(ev(1, 0));
    window.dispatchEvent(Object.assign(new MouseEvent('pointerup'), { pointerId: 2 }));
    vi.runAllTimers();
    press().onPointerUp(ev(1, 100));
    expect(tap).toHaveBeenCalledTimes(1);
  });
});
