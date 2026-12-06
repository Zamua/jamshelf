import { useEffect } from 'react';
import type { Degree } from '../../domain/music';

export interface KeyboardPadTarget {
  resume(): void;
  pressPad(voiceId: string, degree: Degree): void;
  releasePad(voiceId: string): void;
}

// A digit key '1'..'7' -> its scale degree, anything else -> null.
function keyToDegree(key: string): Degree | null {
  if (key >= '1' && key <= '7') return Number(key) as Degree;
  return null;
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
      const degree = keyToDegree(e.key);
      if (degree === null) return;
      target.resume();
      held.add('k' + degree);
      target.pressPad('k' + degree, degree);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const degree = keyToDegree(e.key);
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
