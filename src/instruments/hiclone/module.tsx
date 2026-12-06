import type { InstrumentModule } from '../../shared/instrument';
import { hicloneManifest } from './manifest';
import { useSynth } from './ui/hooks/useSynth';
import { Device } from './ui/three/Device';
import { Manual } from './ui/components/Manual';
import { PlayTools } from './ui/components/PlayTools';
import type { ViewModel } from './application/state';
import type { DeviceHandlers } from './ui/three/deviceProps';

// The HiClone bundled as a jamshelf InstrumentModule: manifest + hook + device + chrome, all
// self-typed over its own VM / DeviceHandlers so the host can mount it without importing the
// instrument's internals.
export const hicloneModule: InstrumentModule<ViewModel, DeviceHandlers> = {
  manifest: hicloneManifest,
  useInstrument: (enabled, transport, audio) => useSynth(enabled, transport, audio),
  Device,
  Manual,
  releaseOnMiss: (handlers) => handlers.onJoyEnd(),
  PlayTools,
  needsFreeClock: true, // no transport bar solo, so the arp/looper step on pad-hold via free-run
};
