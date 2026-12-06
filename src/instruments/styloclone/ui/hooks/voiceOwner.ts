// Who holds the StyloClone's single voice: a pointer (by id) or the desktop keys. Only the holder
// may release it, so a second finger lifting off the vibrato switch, or a mouse click while a key is
// held, leaves the note alone. The last to press takes the voice (mono, last-note priority).
export type VoiceHolder = number | 'keys';

export class VoiceOwner {
  private holder: VoiceHolder | null = null;

  take(who: VoiceHolder): void {
    this.holder = who;
  }
  holds(who: VoiceHolder): boolean {
    return this.holder === who;
  }
  // true when `who` held the voice (and so should silence it)
  drop(who: VoiceHolder): boolean {
    if (this.holder !== who) return false;
    this.holder = null;
    return true;
  }
}
