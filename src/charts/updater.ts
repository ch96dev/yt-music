import {
  CHART_IDS,
  CHARTS,
  chartPeriod,
  parseChart,
  readSnapshot,
  type Chart,
  type ChartId,
  type ChartSnapshot,
  type ChartView,
} from './model';

export interface ChartStore {
  read(): Promise<unknown>;
  write(snapshot: ChartSnapshot): Promise<void>;
}

export type ChartLoader = (
  genre: string,
  period: { start: string; end: string },
) => Promise<unknown>;

/** Does nothing until refresh() is called; keeps the previous chart when an update fails. */
export class ChartUpdater {
  onChange: () => void = () => {};
  private snapshot?: ChartSnapshot;
  private readonly failed = new Set<ChartId>();
  private running?: Promise<void>;

  constructor(
    private readonly store: ChartStore,
    private readonly load: ChartLoader,
    private readonly report: (event: string, data?: Record<string, unknown>) => void = () => {},
    private readonly now: () => Date = () => new Date(),
  ) {}

  view(id: ChartId): ChartView {
    const chart = this.snapshot?.[id];
    return {
      title: CHARTS[id].title,
      day: chart?.day,
      songs: chart?.songs ?? [],
      status: this.failed.has(id) ? 'failed' : this.running ? 'loading' : 'ready',
    };
  }

  chart(id: ChartId): Chart | undefined {
    return this.snapshot?.[id];
  }

  /** Each chart is requested at most once per Korean calendar day after it succeeds. */
  refresh(): Promise<void> {
    this.running ??= this.update().finally(() => {
      this.running = undefined;
      this.onChange();
    });
    return this.running;
  }

  private async update(): Promise<void> {
    if (!this.snapshot) {
      this.snapshot = readSnapshot(await this.store.read().catch(() => undefined));
      this.onChange();
    }
    const snapshot = this.snapshot;
    const period = chartPeriod(this.now());
    const stale = CHART_IDS.filter((id) => snapshot[id]?.day !== period.end);
    if (!stale.length) return;

    const results = await Promise.all(
      stale.map(async (id) => {
        try {
          const songs = parseChart(await this.load(CHARTS[id].genre, period));
          snapshot[id] = { day: period.end, songs };
          this.failed.delete(id);
          this.report('chart-updated', { chart: id, songs: songs.length });
          return true;
        } catch {
          this.failed.add(id);
          this.report('chart-update-failed', { chart: id });
          return false;
        } finally {
          this.onChange();
        }
      }),
    );
    if (results.includes(true))
      await this.store.write(snapshot).catch(() => this.report('chart-save-failed'));
  }
}
