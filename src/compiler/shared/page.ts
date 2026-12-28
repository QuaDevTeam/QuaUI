/** Change the key to switch pages. Zero duration disables both fades. */
export interface PageTransitionSpec {
  key: string
  durationMs: number
}

/** One layer of a page change. Time and duration are in milliseconds.
 * Mount the incoming page above a stable background. Retain the outgoing
 * page for paint only until done(). A key identifies the same live page
 * across updates, including an interrupted exit.
 */
export class PageTransition {
  private constructor(
    private readonly start: number,
    private readonly from: number,
    private readonly to: number,
    private readonly duration: number,
  ) {}

  static enter(now: number, durationMs: number) {
    return new PageTransition(now, 0, 1, durationMs)
  }

  static exit(now: number, durationMs: number) {
    return new PageTransition(now, 1, 0, durationMs)
  }

  private position(now: number): number {
    if (!(this.duration > 0) || !Number.isFinite(this.duration))
      return this.to
    const elapsed = Math.max(0, now - this.start) / this.duration
    return this.to === 1 ? Math.min(1, this.from + elapsed) : Math.max(0, this.from - elapsed)
  }

  /** Reverse along the same curve. Returning from 20% takes 20% of the duration. */
  reverse(now: number, durationMs = this.duration) {
    return new PageTransition(now, this.position(now), 1 - this.to, durationMs)
  }

  opacity(now: number) {
    const t = this.position(now)
    return t * t * (3 - 2 * t)
  }

  done(now: number) {
    return this.position(now) === this.to
  }
}
