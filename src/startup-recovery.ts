// Recovery is confined to startup; never reload an established player session.
export class StartupRecovery {
  private timer?: ReturnType<typeof setTimeout>;
  private active = false;
  private retried = false;
  constructor(
    private readonly retry: () => void,
    private readonly fail: () => void,
    private readonly timeoutMs = 3000,
  ) {}
  start(): void {
    this.stop();
    this.active = true;
    this.retried = false;
    this.arm();
  }
  stop(): void {
    this.active = false;
    clearTimeout(this.timer);
  }
  private arm(): void {
    this.timer = setTimeout(() => {
      if (!this.active) return;
      if (!this.retried) {
        this.retried = true;
        this.retry();
        if (this.active) this.arm();
      } else {
        this.stop();
        this.fail();
      }
    }, this.timeoutMs);
  }
}
