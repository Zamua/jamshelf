import { useEffect } from 'react';
import type { Degree } from '../../domain/music';

export interface KeyboardPadTarget {
  resume(): void;
  pressPad(voiceId: string, degree: Degree): void;
  releasePad(voiceId: string): void;
}

// The digit keys 1..7 (by physical key, so Shift never changes it) -> a scale degree, else null.
function keyToDegree(code: string): Degree | null {
  const m = /^Digit([1-7])$/.exec(code);
  return m ? (Number(m[1]) as Degree) : null;
}

// Desktop play: number keys 1..7 press/release the seven pads. Voice ids 'k1'..'k7' keep keyboard
// voices apart from touch voices. A keyup never arrives once the listener is gone (instrument no
// longer active) or the window lost focus, so both release every key still held.
export function useKeyboardPads(target: KeyboardPadTarget, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const held = new Set<string>();
    const release = (voiceId: string) => {
      if (held.delete(voiceId)) target.releasePad(voiceId);
    };
    const releaseAll = () => {
      for (const voiceId of [...held]) release(voiceId);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const degree = keyToDegree(e.code);
      if (degree === null) return;
      target.resume();
      held.add('k' + degree);
      target.pressPad('k' + degree, degree);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const degree = keyToDegree(e.code);
      if (degree !== null) release('k' + degree);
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
