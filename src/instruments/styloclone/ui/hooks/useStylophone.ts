import { stylocloneManifest } from '../../manifest';
import { useEffect, useMemo, useState } from 'react';
import { StylophoneController } from '../../application/stylophoneController';
import type { ViewModel } from '../../application/state';
import { WebAudioStylophone } from '../../infrastructure/audio/webAudioStylophone';
import { LocalSettingsStore } from '../../../../shared/storage';
import type { StylophoneSettings } from '../../application/ports';
import { useMonoKeys, type MonoKeysTarget } from './useMonoKeys';
import { VoiceOwner } from './voiceOwner';
import type { SharedAudio } from '../../../../rig/rigAudio';
import type { DeviceHandlers } from '../deviceProps';

// React adapter for the framework-agnostic StylophoneController: owns the controller,
// mirrors its ViewModel into React state, exposes DeviceHandlers, and adds desktop keyboard
// play (useMonoKeys). The device (3D keyboard plate) delivers touch/mouse play
// by calling onKeyDown/onKeyUp; nothing here needs to know how.
export function useStylophone(enabled = true, audio?: SharedAudio) {
  const controller = useMemo(() => {
    const ns = stylocloneManifest.id;
    const synth = new WebAudioStylophone(audio, ns);
    return new StylophoneController(synth, new LocalSettingsStore<StylophoneSettings>(ns));
  }, [audio]);
  const [vm, setVm] = useState<ViewModel>(() => controller.getState());

  useEffect(() => controller.subscribe(setVm), [controller]);

  // One voice, one holder (see VoiceOwner): only whoever pressed last can silence it.
  const owner = useMemo(() => new VoiceOwner(), [controller]);
  const keys: MonoKeysTarget = useMemo(
    () => ({
      resume: () => controller.resume(),
      press: (midi) => {
        owner.take('keys');
        controller.pressKey(midi);
      },
      fallBack: (midi) => {
        if (owner.holds('keys')) controller.pressKey(midi);
      },
      release: () => {
        if (owner.drop('keys')) controller.releaseKey();
      },
    }),
    [controller, owner],
  );
  useMonoKeys(keys, enabled);

  // Stuck-note guard: a key's pointer-up is raycast-delivered, so a stylus lifting off the EDGE of
  // a key or in a gap leaves the voice held with no release. The browser always fires a window
  // pointerup/pointercancel, so release from there too, but only for the pointer holding the voice.
  useEffect(() => {
    const release = (e: PointerEvent) => {
      if (owner.drop(e.pointerId)) controller.releaseKey();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [controller, owner]);

  const handlers: DeviceHandlers = useMemo(
    () => ({
      resume: () => controller.resume(),
      onKeyDown: (midi, pointerId) => {
        owner.take(pointerId);
        controller.pressKey(midi);
      },
      onKeyUp: (pointerId) => {
        if (owner.drop(pointerId)) controller.releaseKey();
      },
      onVibratoToggle: () => controller.toggleVibrato(),
      onVoiceCycle: () => controller.nextVoice(),
      onTune: (cents) => controller.setTune(cents),
      onVolume: (v) => controller.setVolume(v),
      onPower: () => controller.togglePower(),
    }),
    [controller, owner],
  );

  return { vm, handlers };
}
