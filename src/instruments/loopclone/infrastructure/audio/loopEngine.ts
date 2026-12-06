import { BEATS_PER_BAR, PPQN, type Transport } from '../../../../transport/transport';
import { DEFAULT_LEVEL, TRACK_COUNT, emptyStation, next, trackState, type Station, type StationEffect, type StationEvent } from '../../domain/loopStation';
import { NullLoopStore, type LoopStore, type SerializedLoops } from '../../application/persistence';
import type { LoopEnginePort, LoopTrackView } from '../../application/loopEnginePort';
import { resample } from '../../domain/resample';

// The LoopClone audio engine: taps the rig's shared input bus (the summed outputs of the devices
// wired in), records it into per-track stereo loop buffers quantized to the shared beat, and plays
// each track back through its own gain (fader level x mute x solo). Recording is TEMPORAL (whatever
// is playing on the wired sources when you hit record), faithful to the RC-505. The first recorded
// track sets the loop length (a whole number of bars); the rest match it. Undo/redo per track keeps
// a bounded stack of buffer states so a record or overdub can be reverted.
//
// Timing note: the transport runs on the wall clock and audio on the ctx clock (the "two clocks");
// we anchor the loop grid to the ctx-time of a transport downbeat, so loops stay ~bar-aligned to the
// drums (within one audio buffer). Sample-tight sync is a later refinement.

const PULSES_PER_BAR = PPQN * BEATS_PER_BAR;
const TAP_SIZE = 4096;
const UNDO_MAX = 8;

interface Track {
  buffer: AudioBuffer | null;
  source: AudioBufferSourceNode | null;
  readonly gain: GainNode;
  level: number;
  muted: boolean;
  undo: (AudioBuffer | null)[];
  redo: (AudioBuffer | null)[];
}

export class LoopEngine implements LoopEnginePort {
  private readonly ctx: AudioContext;
  private readonly transport: Transport;
  private readonly input: AudioNode;
  private readonly tap: ScriptProcessorNode;
  private readonly tracks: Track[];
  private readonly listeners = new Set<() => void>();

  private station: Station = emptyStation(); // which tracks hold loops + the one take in flight
  private loopLenSamples = 0; // set by the first recorded track
  private loopBars = 0;
  private anchorTime = 0; // ctx time of the loop's bar 1

  // the audio of the take being captured (meaningful only while the station is capturing)
  private capL: Float32Array[] = [];
  private capR: Float32Array[] = [];
  private capCount = 0;
  private restoring: SerializedLoops | null = null; // the saved loops a 'restore' effect applies

  private readonly solos = new Set<number>();
  private readonly store: LoopStore;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: AudioContext, input: AudioNode, out: AudioNode, transport: Transport, store?: LoopStore) {
    this.ctx = ctx;
    this.transport = transport;
    this.input = input;
    this.store = store ?? new NullLoopStore();
    this.tracks = Array.from({ length: TRACK_COUNT }, () => {
      const gain = ctx.createGain();
      gain.gain.value = DEFAULT_LEVEL;
      gain.connect(out);
      return { buffer: null, source: null, gain, level: DEFAULT_LEVEL, muted: false, undo: [], redo: [] };
    });
    this.tap = ctx.createScriptProcessor(TAP_SIZE, 2, 2); // connected while attached
    void this.load();
  }

  // Live while mounted: tap the input bus (record only; a silent sink keeps the ScriptProcessor
  // running) and watch the beat (an armed track starts capturing on the next bar downbeat). Returns
  // the detach, which stops playback and writes a pending save. Attach and detach pair in one effect,
  // so StrictMode's mount-cleanup-mount leaves the engine attached instead of disposed.
  attach(): () => void {
    this.tap.onaudioprocess = (e) => this.onAudio(e);
    this.input.connect(this.tap);
    this.tap.connect(this.ctx.destination);
    const offPos = this.transport.onPosition(() => this.onPulse());
    return () => {
      offPos();
      this.flushSave();
      this.tracks.forEach((t) => this.stopSource(t));
      this.tap.onaudioprocess = null;
      try {
        this.input.disconnect(this.tap);
        this.tap.disconnect();
      } catch {
        /* already disconnected */
      }
    };
  }

  // --- persistence: loops survive a reload (loaded STOPPED, iOS needs a gesture before audio) ---
  private async load(): Promise<void> {
    // Retry a few times: an immediate reload can race the previous session's debounced, async save,
    // so the key may land a few hundred ms after this fresh page's first read.
    for (let i = 0; i < 4; i++) {
      if (this.station.capture.kind !== 'idle' || this.tracks.some((tk) => tk.buffer)) return; // a take began
      const s = await this.store.load();
      if (s) return this.restore(s);
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  private restore(s: SerializedLoops): void {
    this.restoring = s;
    this.dispatch({ type: 'restored', present: this.tracks.map((_, i) => !!s.tracks[i]) });
    this.restoring = null;
  }

  private applyRestore(s: SerializedLoops): void {
    // every buffer lives at the context's rate, so a loop saved at another rate is resampled onto it
    const len = Math.max(1, Math.round((s.loopLen * this.ctx.sampleRate) / s.sampleRate));
    this.loopLenSamples = len;
    this.loopBars = s.bars;
    this.anchorTime = this.ctx.currentTime;
    s.tracks.forEach((st, i) => {
      if (!st || i >= TRACK_COUNT) return;
      const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      buf.getChannelData(0).set(resample(st.ch[0].subarray(0, s.loopLen), len));
      buf.getChannelData(1).set(resample(st.ch[1].subarray(0, s.loopLen), len));
      const t = this.tracks[i];
      t.buffer = buf;
      t.level = st.level;
      t.muted = st.muted;
      t.gain.gain.value = 0; // loaded halted; tapping the big button resumes it
    });
  }

  private serialize(): SerializedLoops {
    return {
      v: 1,
      sampleRate: this.ctx.sampleRate,
      loopLen: this.loopLenSamples,
      bars: this.loopBars,
      tracks: this.tracks.map((t) =>
        t.buffer ? { ch: [new Float32Array(t.buffer.getChannelData(0)), new Float32Array(t.buffer.getChannelData(1))], level: t.level, muted: t.muted } : null,
      ),
    };
  }

  // Debounced so a fader drag (many setLevel calls) coalesces into one write of the (heavy) PCM.
  private persist(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.writeNow(), 250);
  }
  private flushSave(): void {
    if (this.saveTimer) this.writeNow();
  }
  private writeNow(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.tracks.some((t) => t.buffer)) this.store.save(this.serialize());
    else this.store.clear();
  }

  // The station's only door: apply the transition, then perform its effects.
  private dispatch(event: StationEvent): void {
    const prev = this.station;
    const { station, effects } = next(prev, event);
    this.station = station;
    for (const fx of effects) this.perform(fx);
    if (station !== prev || effects.length > 0) this.notify();
  }

  private perform(fx: StationEffect): void {
    switch (fx.kind) {
      case 'startCapture':
        // the first record anchors the loop grid
        if (this.loopLenSamples === 0 && !fx.overdub) this.anchorTime = this.ctx.currentTime;
        this.dropCapturedAudio();
        return;
      case 'finishCapture':
        return this.finishCapture(fx.track, fx.overdub);
      case 'discardCapture':
        return this.dropCapturedAudio();
      case 'resume':
        return this.startPlayback(fx.track);
      case 'clear':
        return this.clearTrack(fx.track);
      case 'history':
        return this.stepHistory(fx.track, fx.step);
      case 'restore':
        if (this.restoring) this.applyRestore(this.restoring);
        return;
    }
  }

  private dropCapturedAudio(): void {
    this.capL = [];
    this.capR = [];
    this.capCount = 0;
  }

  // An armed take starts on the next bar downbeat while the transport runs. A STOP or rewind also
  // reports the downbeat, but on a halted clock: the take stays armed for the next play's bar 1.
  private onPulse(): void {
    if (!this.transport.isAdvancing()) return;
    if (this.transport.position().pulse % PULSES_PER_BAR !== 0) return;
    this.dispatch({ type: 'downbeat' });
  }

  // --- the tap: accumulate the input bus while a take is capturing ---
  private onAudio(e: AudioProcessingEvent): void {
    if (this.station.capture.kind !== 'capturing') return;
    this.capL.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    this.capR.push(new Float32Array(e.inputBuffer.getChannelData(1)));
    this.capCount += e.inputBuffer.length;
    // once a loop length exists, a take closes itself after exactly one loop
    if (this.loopLenSamples > 0 && this.capCount >= this.loopLenSamples) this.dispatch({ type: 'loopFilled' });
  }

  // --- the big round button: record -> play -> overdub -> play, or resume a stopped track ---
  button(i: number): void {
    this.dispatch({ type: 'button', track: i, advancing: this.transport.isAdvancing() });
  }

  private barSamples(): number {
    const bpm = this.transport.getBpm();
    return Math.max(1, Math.round((this.ctx.sampleRate * 60) / bpm)) * 4;
  }

  // Close the captured audio into track i's buffer + start it looping.
  private finishCapture(i: number, overdub: boolean): void {
    const t = this.tracks[i];

    if (this.loopLenSamples === 0) {
      // first track: snap the captured length to a whole number of bars (>= 1)
      const bar = this.barSamples();
      this.loopBars = Math.max(1, Math.round(this.capCount / bar));
      this.loopLenSamples = this.loopBars * bar;
    }
    const len = this.loopLenSamples;
    const buf = t.buffer && overdub ? this.copyBuffer(t.buffer) : this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    // The tap (a ScriptProcessor) sees audio ~one block + the output latency LATE, so the samples we
    // start accumulating on the downbeat are actually from just BEFORE it - a loop recorded raw plays
    // late vs the drums. Compensate by folding the capture back EARLIER by that latency (wrap-add, so
    // the pre-downbeat tail lands at the end of the loop). Consistent across takes, so overdubs align.
    const off = (((TAP_SIZE + Math.round((this.ctx.baseLatency || 0) * this.ctx.sampleRate)) % len) + len) % len;
    const cap = [flatten(this.capL), flatten(this.capR)];
    for (let ch = 0; ch < 2; ch++) {
      const dst = buf.getChannelData(ch);
      const src = cap[ch];
      for (let n = 0; n < src.length; n++) dst[(n - off + len) % len] += src[n];
    }
    // undo: remember what the track was before this take
    this.pushUndo(t, overdub ? t.buffer : null);
    t.buffer = buf;
    this.dropCapturedAudio();
    this.startPlayback(i);
    this.persist();
  }

  // Start (or restart) a track's loop source, phase-aligned to the loop grid.
  private startPlayback(i: number): void {
    const t = this.tracks[i];
    if (!t.buffer || this.loopLenSamples <= 0) return;
    this.stopSource(t);
    const src = this.ctx.createBufferSource();
    src.buffer = t.buffer;
    src.loop = true;
    src.connect(t.gain);
    // start at the next loop boundary so every track is phase-locked to bar 1
    const lenSec = this.loopLenSamples / this.ctx.sampleRate;
    const now = this.ctx.currentTime;
    const elapsed = now - this.anchorTime;
    const boundary = this.anchorTime + Math.max(0, Math.ceil(elapsed / lenSec)) * lenSec;
    const at = Math.max(now + 0.02, boundary);
    src.start(at);
    t.source = src;
    this.applyGain(t, i);
  }

  private stopSource(t: Track): void {
    if (t.source) {
      try {
        t.source.onended = null;
        t.source.stop();
        t.source.disconnect();
      } catch {
        /* already stopped */
      }
      t.source = null;
    }
  }

  // --- mute / solo / level ---
  private applyGain(t: Track, i: number): void {
    const soloActive = this.solos.size > 0;
    const audible = !t.muted && (!soloActive || this.solos.has(i));
    t.gain.gain.setTargetAtTime(audible ? t.level : 0, this.ctx.currentTime, 0.015);
  }
  private applyAllGains(): void {
    this.tracks.forEach((t, i) => this.applyGain(t, i));
  }

  setLevel(i: number, level: number): void {
    const t = this.tracks[i];
    t.level = Math.max(0, Math.min(1, level));
    this.applyGain(t, i);
    this.notify();
    this.persist();
  }
  mute(i: number): void {
    const t = this.tracks[i];
    t.muted = !t.muted; // phase-preserving: the loop keeps running, silenced
    this.applyGain(t, i);
    this.notify();
    this.persist();
  }
  solo(i: number): void {
    if (this.solos.has(i)) this.solos.delete(i);
    else this.solos.add(i);
    this.applyAllGains();
    this.notify();
  }

  // The stop button: mute (the loop keeps running in sync).
  stop(i: number): void {
    this.mute(i);
  }
  // ALL: start/stop (mute all / unmute all).
  allStop(): void {
    const anyLive = this.tracks.some((t) => t.buffer && !t.muted);
    this.tracks.forEach((t, i) => {
      if (t.buffer) t.muted = anyLive;
      this.applyGain(t, i);
    });
    this.notify();
    this.persist();
  }

  clear(i: number): void {
    this.dispatch({ type: 'clear', track: i });
  }

  private clearTrack(i: number): void {
    const t = this.tracks[i];
    this.pushUndo(t, t.buffer);
    this.stopSource(t);
    t.buffer = null;
    t.muted = false;
    this.solos.delete(i);
    this.forgetGridIfEmpty();
    this.persist();
  }

  // Last loop gone -> the next record sets a fresh length.
  private forgetGridIfEmpty(): void {
    if (this.tracks.some((x) => x.buffer)) return;
    this.loopLenSamples = 0;
    this.loopBars = 0;
  }

  // A loop brought back onto an empty station (undo a clear, redo a first take) sets the grid again.
  private adoptGrid(buf: AudioBuffer): void {
    if (this.loopLenSamples > 0) return;
    this.loopLenSamples = buf.length;
    this.loopBars = Math.max(1, Math.round(buf.length / this.barSamples()));
    this.anchorTime = this.ctx.currentTime;
  }

  // --- undo / redo per track ---
  private pushUndo(t: Track, prev: AudioBuffer | null): void {
    t.undo.push(prev);
    if (t.undo.length > UNDO_MAX) t.undo.shift();
    t.redo = [];
  }
  undo(i: number): void {
    this.dispatch({ type: 'history', track: i, step: 'undo', result: peek(this.tracks[i].undo) });
  }
  redo(i: number): void {
    this.dispatch({ type: 'history', track: i, step: 'redo', result: peek(this.tracks[i].redo) });
  }
  private stepHistory(i: number, step: 'undo' | 'redo'): void {
    const t = this.tracks[i];
    const [from, to] = step === 'undo' ? [t.undo, t.redo] : [t.redo, t.undo];
    to.push(t.buffer);
    t.buffer = from.pop() ?? null;
    if (t.buffer) {
      this.adoptGrid(t.buffer);
      this.startPlayback(i);
    } else {
      this.stopSource(t);
      this.forgetGridIfEmpty();
    }
    this.persist();
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  private notify(): void {
    for (const cb of this.listeners) cb();
  }

  // --- views + teardown ---
  view(): LoopTrackView[] {
    return this.tracks.map((t, i) => ({ state: trackState(this.station, i), level: t.level, muted: t.muted, soloed: this.solos.has(i) }));
  }
  canUndo(i: number): boolean {
    return this.tracks[i].undo.length > 0;
  }

  private copyBuffer(b: AudioBuffer): AudioBuffer {
    const c = this.ctx.createBuffer(b.numberOfChannels, b.length, b.sampleRate);
    for (let ch = 0; ch < b.numberOfChannels; ch++) c.getChannelData(ch).set(b.getChannelData(ch));
    return c;
  }
}

// What an undo or redo step would leave on the track.
function peek(stack: (AudioBuffer | null)[]): 'loop' | 'empty' | 'none' {
  if (stack.length === 0) return 'none';
  return stack[stack.length - 1] ? 'loop' : 'empty';
}

function flatten(chunks: Float32Array[]): Float32Array {
  let n = 0;
  for (const c of chunks) n += c.length;
  const out = new Float32Array(n);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
