// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { KEY_FOR_CODE, useMonoKeys, type MonoKeysTarget } from '../useMonoKeys';
import type { Midi } from '../../../domain/keyboard';

// The single voice: what is sounding now (null = silence).
class FakeVoice implements MonoKeysTarget {
  sounding: Midi | null = null;
  resume(): void {}
  press(midi: Midi): void {
    this.sounding = midi;
  }
  fallBack(midi: Midi): void {
    this.sounding = midi;
  }
  release(): void {
    this.sounding = null;
  }
}

const down = (code: string, key = code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key }));
const up = (code: string, key = code) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key }));

afterEach(cleanup);

describe('useMonoKeys', () => {
  it('a later key takes the voice, and releasing it falls back to the key still held', () => {
    const v = new FakeVoice();
    renderHook(() => useMonoKeys(v, true));
    down('KeyQ');
    down('KeyW');
    expect(v.sounding).toBe(KEY_FOR_CODE.KeyW);
    up('KeyW');
    expect(v.sounding).toBe(KEY_FOR_CODE.KeyQ);
    up('KeyQ');
    expect(v.sounding).toBeNull();
  });

  it('a key held when the window loses focus is released and never comes back', () => {
    const v = new FakeVoice();
    renderHook(() => useMonoKeys(v, true));
    down('KeyQ');
    window.dispatchEvent(new Event('blur'));
    expect(v.sounding).toBeNull();
    down('KeyW');
    up('KeyW');
    expect(v.sounding).toBeNull(); // the forgotten Q is not re-pressed
  });

  it('a key held when the instrument stops being active is released', () => {
    const v = new FakeVoice();
    const { rerender } = renderHook(({ on }) => useMonoKeys(v, on), { initialProps: { on: true } });
    down('KeyE');
    rerender({ on: false });
    expect(v.sounding).toBeNull();
  });

  it('a key released with Shift held still releases it', () => {
    const v = new FakeVoice();
    renderHook(() => useMonoKeys(v, true));
    down('Digit1', '1');
    expect(v.sounding).toBe(KEY_FOR_CODE.Digit1);
    up('Digit1', '!');
    expect(v.sounding).toBeNull();
  });

  it('maps twelve naturals and eight accidentals', () => {
    expect(Object.keys(KEY_FOR_CODE)).toHaveLength(20);
  });
});
