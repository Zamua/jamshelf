import { describe, it, expect } from 'vitest';
import { Transport } from '../../../../transport/transport';
import { LoopStationController } from '../loopStationController';
import { NullLoopEngine } from '../loopEnginePort';

// tapTempo is pure timing logic: no audio needed.
describe('LoopStationController tapTempo', () => {
  it('sets BPM from the average tap interval', () => {
    const t = new Transport();
    const c = new LoopStationController(t, new NullLoopEngine());
    c.tapTempo(0);
    c.tapTempo(500);
    c.tapTempo(1000);
    c.tapTempo(1500); // 500ms apart = 120 BPM
    expect(t.getBpm()).toBe(120);
  });

  it('needs at least two taps before it changes tempo', () => {
    const t = new Transport();
    const before = t.getBpm();
    const c = new LoopStationController(t, new NullLoopEngine());
    c.tapTempo(0); // a single tap does nothing
    expect(t.getBpm()).toBe(before);
  });

  it('restarts the count after a long gap', () => {
    const t = new Transport();
    const c = new LoopStationController(t, new NullLoopEngine());
    c.tapTempo(0);
    c.tapTempo(500); // 120 BPM
    expect(t.getBpm()).toBe(120);
    c.tapTempo(9000); // > 2s gap: fresh count (single tap, no change)
    c.tapTempo(9400);
    c.tapTempo(9800); // 400ms apart = 150 BPM
    expect(t.getBpm()).toBe(150);
  });
});

describe('LoopStationController attach', () => {
  it('detaching stops following the transport, so a remount leaks no listener', () => {
    const t = new Transport();
    const c = new LoopStationController(t, new NullLoopEngine());
    const seen: number[] = [];
    c.subscribe((vm) => seen.push(vm.bpm));
    seen.length = 0;
    const detach = c.attach();
    t.setBpm(100);
    expect(seen).toEqual([100]);
    detach();
    t.setBpm(110);
    expect(seen).toEqual([100]);
  });
});
