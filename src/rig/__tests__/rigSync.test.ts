import { describe, it, expect, afterEach } from 'vitest';
import { BroadcastChannelSync, type RigSyncEvent } from '../rigSync';

const open: BroadcastChannelSync[] = [];
const peer = (room: string) => {
  const s = new BroadcastChannelSync(room);
  open.push(s);
  return s;
};
const collect = (s: BroadcastChannelSync) => {
  const got: RigSyncEvent[] = [];
  s.onEvent((ev) => got.push(ev));
  return got;
};
// BroadcastChannel delivers on a later task.
const settle = () => new Promise((r) => setTimeout(r, 20));

afterEach(() => {
  for (const s of open.splice(0)) s.dispose();
});

describe('BroadcastChannelSync', () => {
  it('a peer in the same room hears an event, the sender does not hear its own', async () => {
    const a = peer('r1');
    const b = peer('r1');
    const gotA = collect(a);
    const gotB = collect(b);
    a.send({ type: 'wire', device: 'hiclone', on: true });
    await settle();
    expect(gotB).toEqual([{ type: 'wire', device: 'hiclone', on: true }]);
    expect(gotA).toEqual([]);
  });

  it('a peer in another room hears nothing', async () => {
    const a = peer('r1');
    const gotOther = collect(peer('r2'));
    a.send({ type: 'hello' });
    await settle();
    expect(gotOther).toEqual([]);
  });

  it('an unsubscribed listener hears nothing more', async () => {
    const a = peer('r1');
    const b = peer('r1');
    const got: RigSyncEvent[] = [];
    const off = b.onEvent((ev) => got.push(ev));
    off();
    a.send({ type: 'hello' });
    await settle();
    expect(got).toEqual([]);
  });

  it('sending after dispose is dropped quietly', () => {
    const a = new BroadcastChannelSync('r1');
    a.dispose();
    expect(() => a.send({ type: 'hello' })).not.toThrow();
  });

  it('each peer gets its own id', () => {
    expect(peer('r1').self).not.toBe(peer('r1').self);
  });
});
