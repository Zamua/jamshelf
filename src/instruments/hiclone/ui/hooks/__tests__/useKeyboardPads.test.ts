// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { useKeyboardPads, type KeyboardPadTarget } from '../useKeyboardPads';

class FakeTarget implements KeyboardPadTarget {
  readonly held = new Set<string>();
  resume(): void {}
  pressPad(voiceId: string): void {
    this.held.add(voiceId);
  }
  releasePad(voiceId: string): void {
    this.held.delete(voiceId);
  }
}

const key = (type: 'keydown' | 'keyup', k: string) => window.dispatchEvent(new KeyboardEvent(type, { key: k, code: 'Digit' + k }));

afterEach(cleanup);

describe('useKeyboardPads', () => {
  it('a key press and release sounds and silences its pad', () => {
    const t = new FakeTarget();
    renderHook(() => useKeyboardPads(t, true));
    key('keydown', '3');
    expect([...t.held]).toEqual(['k3']);
    key('keyup', '3');
    expect(t.held.size).toBe(0);
  });

  it('a key held when the instrument stops being active is released', () => {
    const t = new FakeTarget();
    const { rerender } = renderHook(({ on }) => useKeyboardPads(t, on), { initialProps: { on: true } });
    key('keydown', '2');
    rerender({ on: false });
    expect(t.held.size).toBe(0);
  });

  it('a key held when the window loses focus is released', () => {
    const t = new FakeTarget();
    renderHook(() => useKeyboardPads(t, true));
    key('keydown', '5');
    window.dispatchEvent(new Event('blur'));
    expect(t.held.size).toBe(0);
  });

  it('a key released with Shift held still silences its pad', () => {
    const t = new FakeTarget();
    renderHook(() => useKeyboardPads(t, true));
    key('keydown', '1');
    window.dispatchEvent(new KeyboardEvent('keyup', { key: '!', code: 'Digit1', shiftKey: true }));
    expect(t.held.size).toBe(0);
  });

  it('a disabled instrument ignores keys', () => {
    const t = new FakeTarget();
    renderHook(() => useKeyboardPads(t, false));
    key('keydown', '1');
    expect(t.held.size).toBe(0);
  });
});
