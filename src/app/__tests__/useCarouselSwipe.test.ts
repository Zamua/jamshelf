// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { useCarouselSwipe } from '../useGestures';
import type { Carousel } from '../../stage/motion';

const ptr = (type: string, clientX = 0) => window.dispatchEvent(new MouseEvent(type, { clientX }));

function setup(enabled = true) {
  const carousel = { current: { pos: 1, target: 1, dragging: false } as Carousel };
  const onSettle = vi.fn();
  const hook = renderHook(({ on }) => useCarouselSwipe(on, 4, carousel, onSettle), { initialProps: { on: enabled } });
  return { ...hook, carousel, onSettle };
}

afterEach(cleanup);

describe('useCarouselSwipe', () => {
  it('a drag moves the carousel and release snaps to the nearest instrument', () => {
    const { carousel, onSettle } = setup();
    ptr('pointerdown', 300);
    expect(carousel.current.dragging).toBe(true);
    ptr('pointermove', -1000);
    expect(carousel.current.pos).toBeGreaterThan(1);
    ptr('pointerup');
    expect(carousel.current.dragging).toBe(false);
    expect(carousel.current.target).toBeGreaterThan(1);
    expect(onSettle).toHaveBeenCalledWith(carousel.current.target);
  });

  it('a move with no press does nothing', () => {
    const { carousel, onSettle } = setup();
    ptr('pointermove', -1000);
    ptr('pointerup');
    expect(carousel.current.pos).toBe(1);
    expect(onSettle).not.toHaveBeenCalled();
  });

  it('a press that turns the swipe off settles the carousel instead of leaving it dragging', () => {
    const { carousel, rerender, onSettle } = setup();
    ptr('pointerdown', 300);
    rerender({ on: false });
    expect(carousel.current.dragging).toBe(false);
    expect(onSettle).toHaveBeenCalledWith(1);
  });

  it('a disabled carousel ignores pointers', () => {
    const { carousel } = setup(false);
    ptr('pointerdown', 300);
    expect(carousel.current.dragging).toBe(false);
  });
});
