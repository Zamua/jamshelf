// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useRigLibrary } from '../rigLibrary';
import { createRig, listRigs, loadRig } from '../../rig/rigStore';

function setup(onShelf = true) {
  const resume = vi.fn();
  const onNavigate = vi.fn();
  const hook = renderHook(({ shelf }) => useRigLibrary({ onShelf: shelf, resume, onNavigate }), {
    initialProps: { shelf: onShelf },
  });
  return { ...hook, resume, onNavigate };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('useRigLibrary', () => {
  it('a tap lays an instrument on the desk and a second tap takes it off', () => {
    const { result } = setup();
    act(() => result.current.newRig());
    act(() => result.current.toggleOnDesk('hiclone'));
    expect(Object.keys(result.current.placements)).toEqual(['hiclone']);
    act(() => result.current.toggleOnDesk('hiclone'));
    expect(result.current.placements).toEqual({});
  });

  it('saving a new build stores a rig and opens its room', () => {
    const { result, onNavigate } = setup();
    act(() => result.current.newRig());
    act(() => result.current.toggleOnDesk('trb0b'));
    act(() => result.current.saveBuild());
    const [saved] = listRigs();
    expect(saved).toBeDefined();
    expect(onNavigate).toHaveBeenCalledWith(`/rig/${saved.uuid}`);
    expect(result.current.building).toBe(false);
  });

  it('an empty build saves nothing', () => {
    const { result, onNavigate } = setup();
    act(() => result.current.newRig());
    act(() => result.current.saveBuild());
    expect(listRigs()).toEqual([]);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(result.current.building).toBe(true);
  });

  it('saving an edit keeps the rig uuid', () => {
    const uuid = createRig(['hiclone'], { hiclone: { x: 0, z: 0, yaw: 0 } });
    const { result, onNavigate } = setup();
    act(() => result.current.editRig(uuid));
    expect(result.current.editingUuid).toBe(uuid);
    act(() => result.current.toggleOnDesk('styloclone'));
    act(() => result.current.saveBuild());
    expect(onNavigate).toHaveBeenCalledWith(`/rig/${uuid}`);
    expect(loadRig(uuid)?.instruments.sort()).toEqual(['hiclone', 'styloclone']);
    expect(listRigs()).toHaveLength(1);
  });

  it('a declined delete keeps the rig', () => {
    const uuid = createRig(['hiclone'], { hiclone: { x: 0, z: 0, yaw: 0 } });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = setup();
    act(() => result.current.removeRig(uuid));
    expect(loadRig(uuid)).not.toBeNull();
  });

  it('opening a saved rig wakes its instruments and enters its room', () => {
    const uuid = createRig(['hiclone'], { hiclone: { x: 0, z: 0, yaw: 0 } });
    const { result, resume, onNavigate } = setup();
    act(() => result.current.openDrawer());
    act(() => result.current.openRig(uuid));
    expect(resume).toHaveBeenCalledWith(['hiclone']);
    expect(onNavigate).toHaveBeenCalledWith(`/rig/${uuid}`);
    expect(result.current.drawerOpen).toBe(false);
  });

  it('a confirmed delete drops the rig from the list', () => {
    const uuid = createRig(['hiclone'], { hiclone: { x: 0, z: 0, yaw: 0 } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { result } = setup();
    expect(result.current.rigs).toHaveLength(1);
    act(() => result.current.removeRig(uuid));
    expect(loadRig(uuid)).toBeNull();
    expect(result.current.rigs).toEqual([]);
  });

  it('leaving the shelf closes the drawer', () => {
    const { result, rerender } = setup();
    act(() => result.current.openDrawer());
    expect(result.current.drawerOpen).toBe(true);
    rerender({ shelf: false });
    expect(result.current.drawerOpen).toBe(false);
  });
});
