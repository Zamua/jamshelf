// Instrument id -> PNG data URL, filled by the thumbnail forge for the session.
export const thumbCache = new Map<string, string>();

export function getDeviceThumb(id: string): string | undefined {
  return thumbCache.get(id);
}
