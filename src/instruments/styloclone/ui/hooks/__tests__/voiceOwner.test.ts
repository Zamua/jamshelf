import { describe, it, expect } from 'vitest';
import { VoiceOwner } from '../voiceOwner';

describe('VoiceOwner', () => {
  it('only the holder can drop the voice', () => {
    const o = new VoiceOwner();
    o.take(1);
    expect(o.drop(2)).toBe(false); // another finger lifting
    expect(o.drop('keys')).toBe(false);
    expect(o.drop(1)).toBe(true);
    expect(o.drop(1)).toBe(false); // already silent
  });

  it('the last to press takes the voice', () => {
    const o = new VoiceOwner();
    o.take('keys');
    o.take(7);
    expect(o.holds('keys')).toBe(false);
    expect(o.holds(7)).toBe(true);
  });
});
