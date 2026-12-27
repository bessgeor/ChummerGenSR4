/**
 * The deadline of one repair attempt, shared by all its tries: it starts with the attempt's first model job and bounds
 * every try's jobs, build and narrow check start, however long a try waited for its place in the model pool.
 */
export class AttemptDeadline {
  private startedAt: Date | null = null;

  /** `usedMs` had passed when a usage limit stopped the attempt: the wait does not count. */
  constructor(readonly ms: number, private readonly now: () => Date, private readonly usedMs = 0) {}

  /** Starts the deadline with the first model job that gets its place; later calls change nothing. */
  start(): void {
    this.startedAt ??= this.beginning();
  }

  /** The time the deadline falls, in milliseconds since the epoch; before any job started, what is left of it from now. */
  get at(): number {
    return (this.startedAt ?? this.beginning()).getTime() + this.ms;
  }

  /** How much of the deadline had passed at `time`; without one, what had passed before the attempt went on. */
  usedUntil(time: number | null): number {
    return time === null || this.startedAt === null ? this.usedMs : Math.max(time - this.startedAt.getTime(), this.usedMs);
  }

  private beginning(): Date {
    return new Date(this.now().getTime() - this.usedMs);
  }

  minutesLeft(): number {
    return (this.at - this.now().getTime()) / 60_000;
  }

  get passed(): boolean {
    return this.minutesLeft() <= 0;
  }
}
