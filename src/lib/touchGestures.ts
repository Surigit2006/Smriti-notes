export interface TwoFingerTapOptions {
  /** Max duration (ms) between earliest touch down and final touch lift. */
  maxDurationMs?: number;
  /** Max chord distance (px) any finger may travel before cancelling tap. */
  maxMovementPx?: number;
  /** Max stagger (ms) between 1st and 2nd finger down to count as simultaneous. */
  maxStaggerMs?: number;
}

interface TouchPointRecord {
  startX: number;
  startY: number;
  x: number;
  y: number;
  startTime: number;
}

/**
 * Recognizes a quick two-finger touch tap on pinch-enabled touch-none canvases
 * without interfering with single-finger drawing or two-finger pinch-zoom.
 */
export class TwoFingerTapTracker {
  private readonly maxDurationMs: number;
  private readonly maxMovementPx: number;
  private readonly maxStaggerMs: number;

  private pointers = new Map<number, TouchPointRecord>();
  private sawTwoFingers = false;
  private cancelled = false;
  private lastTwoMidpoint: { x: number; y: number } | null = null;
  private firstDownAt = 0;

  constructor(options: TwoFingerTapOptions = {}) {
    this.maxDurationMs = options.maxDurationMs ?? 420;
    this.maxMovementPx = options.maxMovementPx ?? 12;
    this.maxStaggerMs = options.maxStaggerMs ?? 250;
  }

  onPointerDown(
    pointerId: number,
    x: number,
    y: number,
    now = Date.now(),
  ): void {
    if (this.pointers.size === 0) {
      this.sawTwoFingers = false;
      this.cancelled = false;
      this.lastTwoMidpoint = null;
      this.firstDownAt = now;
    }

    this.pointers.set(pointerId, { startX: x, startY: y, x, y, startTime: now });

    if (this.pointers.size === 2) {
      if (now - this.firstDownAt <= this.maxStaggerMs && !this.cancelled) {
        this.sawTwoFingers = true;
        this.updateMidpoint();
      } else {
        this.cancelled = true;
      }
    } else if (this.pointers.size > 2) {
      this.cancelled = true;
    }
  }

  onPointerMove(pointerId: number, x: number, y: number): void {
    const rec = this.pointers.get(pointerId);
    if (!rec) return;
    rec.x = x;
    rec.y = y;

    if (Math.hypot(x - rec.startX, y - rec.startY) > this.maxMovementPx) {
      this.cancelled = true;
    } else if (this.pointers.size === 2 && !this.cancelled) {
      this.updateMidpoint();
    }
  }

  /**
   * Returns `{ x, y }` midpoint if a clean two-finger tap just completed
   * (both fingers lifted within thresholds), otherwise `null`.
   */
  onPointerUp(
    pointerId: number,
    now = Date.now(),
  ): { x: number; y: number } | null {
    if (this.pointers.size === 2 && !this.cancelled) {
      this.updateMidpoint();
    }

    this.pointers.delete(pointerId);

    if (this.pointers.size > 0) {
      return null;
    }

    const result =
      this.sawTwoFingers &&
      !this.cancelled &&
      now - this.firstDownAt <= this.maxDurationMs
        ? this.lastTwoMidpoint
        : null;

    this.reset();
    return result;
  }

  onPointerCancel(pointerId: number): void {
    this.cancelled = true;
    this.pointers.delete(pointerId);
    if (this.pointers.size === 0) {
      this.reset();
    }
  }

  private updateMidpoint(): void {
    if (this.pointers.size !== 2) return;
    const [a, b] = Array.from(this.pointers.values());
    this.lastTwoMidpoint = {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }

  private reset(): void {
    this.pointers.clear();
    this.sawTwoFingers = false;
    this.cancelled = false;
    this.lastTwoMidpoint = null;
    this.firstDownAt = 0;
  }
}
