import { trb0bManifest } from '../../manifest';
import { useEffect, useMemo, useState } from 'react';
import { DrumMachineController } from '../../application/drumMachineController';
import type { ViewModel } from '../../application/state';
import { WebAudioDrums } from '../../infrastructure/audio/webAudioDrums';
import { LocalSettingsStore } from '../../../../shared/storage';
import type { DrumSettings } from '../../application/ports';
import type { Transport } from '../../../../transport/transport';
import type { SharedAudio } from '../../../../rig/rigAudio';
import { VOICES, STEPS } from '../../domain/sequencer';
import type { DeviceHandlers } from '../deviceProps';

// React adapter for the framework-agnostic DrumMachineController: owns the controller, mirrors its
// ViewModel into React state, exposes DeviceHandlers, and adds desktop keys. Space = play/stop,
// digits 1-8 pick a voice, and the space is left for the step buttons on the device.
// START toggles the shared Transport it was handed.
export function useDrumMachine(enabled: boolean, transport: Transport, audio?: SharedAudio) {
  const controller = useMemo(() => {
    const ns = trb0bManifest.id;
    const synth = new WebAudioDrums(audio, ns);
    return new DrumMachineController(synth, transport, new LocalSettingsStore<DrumSettings>(ns));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transport]);
  const [vm, setVm] = useState<ViewModel>(() => controller.getState());

  useEffect(() => controller.subscribe(setVm), [controller]);

  // Desktop keys (only for the active instrument): space toggles play/stop; 1-8 select a voice.
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') {
        e.preventDefault();
        controller.resume();
        controller.togglePlay();
      } else if (e.key >= '1' && e.key <= '8') {
        const i = Number(e.key) - 1;
        if (i < VOICES.length) controller.selectVoice(VOICES[i]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [controller, enabled]);

  const handlers: DeviceHandlers = useMemo(
    () => ({
      resume: () => controller.resume(),
      onStepToggle: (step) => {
        controller.resume();
        if (step >= 0 && step < STEPS) controller.toggleStep(step);
      },
      onVoiceSelect: (voice) => controller.selectVoice(voice),
      onLevel: (voice, level) => controller.setLevel(voice, level),
      onPlayStop: () => {
        controller.resume();
        controller.togglePlay();
      },
      onTempo: (bpm) => controller.setBpm(bpm),
      onClear: () => controller.clearSelected(),
      onPower: () => controller.togglePower(),
    }),
    [controller],
  );

  return { vm, handlers };
}
