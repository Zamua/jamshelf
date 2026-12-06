import { BODY_THEMES } from '../three/palette';
import type { ViewModel } from '../../application/state';
import type { DeviceHandlers } from '../three/deviceProps';

// The HiClone's play-chrome extra: the shell-color swatch button (cycles the anodized edition).
export function PlayTools({ vm, handlers }: { vm: ViewModel; handlers: DeviceHandlers }) {
  const theme = BODY_THEMES[vm.themeIndex % BODY_THEMES.length];
  return (
    <button
      className="tool-btn tool-swatch"
      onClick={handlers.onSwapColor}
      aria-label="Swap the device color"
      title={theme.name}
      style={{ background: theme.body }}
    />
  );
}
