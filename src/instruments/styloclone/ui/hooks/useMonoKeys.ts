import { useEffect } from 'react';
import { KEYS, keyRow, type Midi } from '../../domain/keyboard';

export interface MonoKeysTarget {
  resume(): void;
  press(midi: Midi): void; // a key went down: sound it
  fallBack(midi: Midi): void; // the sounding key lifted while another is still held: sound that one
  release(): void; // the last held key lifted
}

// Desktop keyboard -> the 20 keys, by physical key (KeyboardEvent.code) so Shift or a layout never
// changes which note a key is. Naturals sit on the QWERTY letter row, accidentals on the number row
// above (piano-ish). Built by walking KEYS in pitch order.
const NATURAL_ROW = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'];
const ACCIDENTAL_ROW = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'];
export const KEY_FOR_CODE: Readonly<Record<string, Midi>> = (() => {
  const map: Record<string, Midi> = {};
  let n = 0;
  let a = 0;
  for (const midi of KEYS) {
    if (keyRow(midi) === 'natural') {
      if (n < NATURAL_ROW.length) map[NATURAL_ROW[n++]] = midi;
    } else if (a < ACCIDENTAL_ROW.length) {
      map[ACCIDENTAL_ROW[a++]] = midi;
    }
  }
  return map;
})();

// Desktop play with MONO last-note priority: a stack of held keys; a press sounds the new key;
// releasing it falls back to the most recent key still held, or silence. A keyup never arrives
// once the listener is gone (instrument no longer active) or the window lost focus, so both drop
// every held key.
export function useMonoKeys(target: MonoKeysTarget, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let held: string[] = [];
    const releaseAll = () => {
      if (held.length === 0) return;
      held = [];
      target.release();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const midi = KEY_FOR_CODE[e.code];
      if (midi === undefined) return;
      target.resume();
      held = [...held.filter((c) => c !== e.code), e.code];
      target.press(midi);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!held.includes(e.code)) return;
      held = held.filter((c) => c !== e.code);
      const top = held[held.length - 1];
      if (top !== undefined) target.fallBack(KEY_FOR_CODE[top]);
      else target.release();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAll);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
      releaseAll();
    };
  }, [target, enabled]);
}
