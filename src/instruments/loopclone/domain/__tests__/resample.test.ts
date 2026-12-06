import { describe, it, expect } from 'vitest';
import { resample } from '../resample';

describe('resample', () => {
  it('returns the input when the length already matches', () => {
    const src = new Float32Array([1, 2, 3]);
    expect(resample(src, 3)).toBe(src);
  });

  it('interpolates between neighbours when stretching', () => {
    expect([...resample(new Float32Array([0, 2]), 4)]).toEqual([0, 1, 2, 2]);
  });

  it('keeps the shape when shrinking', () => {
    expect([...resample(new Float32Array([0, 1, 2, 3]), 2)]).toEqual([0, 2]);
  });
});
