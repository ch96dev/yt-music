export interface StartupTiming {
  navigationMs: number;
  readinessMs: number;
}

export const STARTUP_TIMING: StartupTiming = {
  navigationMs: 45000,
  readinessMs: 15000,
};

// Network loading and renderer readiness have separate deadlines. A hidden,
// loaded page can wait for its first visible layout without becoming an error.
export class StartupRecovery {
  private timer?: ReturnType<typeof setTimeout>;
  private active = false;
  private retried = false;
  private visible = true;
  private phase: 'navigation' | 'readiness' = 'navigation';
  constructor(
    private readonly retry: () => void,
    private readonly fail: () => void,
    private readonly timing: StartupTiming = STARTUP_TIMING,
  ) {}
  start(visible = true): void {
    this.stop();
    this.active = true;
    this.retried = false;
    this.visible = visible;
    this.phase = 'navigation';
    this.arm();
  }

  documentLoaded(): void {
    if (!this.active) return;
    this.phase = 'readiness';
    this.arm();
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    if (this.active && this.phase === 'readiness') this.arm();
  }

  stop(): void {
    this.active = false;
    clearTimeout(this.timer);
  }
  private arm(): void {
    clearTimeout(this.timer);
    if (!this.active || (this.phase === 'readiness' && !this.visible)) return;
    const delay = this.phase === 'navigation' ? this.timing.navigationMs : this.timing.readinessMs;
    this.timer = setTimeout(() => {
      if (!this.active) return;
      if (!this.retried) {
        this.retried = true;
        this.phase = 'navigation';
        this.arm();
        this.retry();
      } else {
        this.stop();
        this.fail();
      }
    }, delay);
  }
}
