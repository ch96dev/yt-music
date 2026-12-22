import { CHART_IDS, CHARTS, type Chart, type ChartId, type Song } from '../charts/model';
import { ApiError, type PlaylistItem, type YouTubeApi } from './youtube-api';

export interface PlaylistAccount {
  /** The user has supplied their Google client file. */
  hasClient(): Promise<boolean>;
  isConnected(): Promise<boolean>;
  connect(): Promise<void>;
}

interface PlaylistState {
  id: string;
  /** Videos this app added. Anything the user adds by hand is never removed. */
  added: string[];
  completedDay?: string;
}

interface SyncState {
  videos: Record<string, string | null>;
  playlists: Partial<Record<ChartId, PlaylistState>>;
}

export interface SyncStore {
  read(): Promise<unknown>;
  write(state: SyncState): Promise<void>;
}

export type SyncStatus =
  'setup' | 'disconnected' | 'connecting' | 'syncing' | 'waiting' | 'failed' | 'ready';

export interface PlaylistView {
  status: SyncStatus;
  songs: number;
}

interface Work {
  id: ChartId;
  chart: Chart;
  playlist: PlaylistState;
  items: PlaylistItem[];
  kept: Set<string>;
  last: number;
}

const songKey = (song: Song) => `${song.title}|${song.artist}`;

/** Mirrors the charts into the user's own private playlists, resuming across daily quotas. */
export class PlaylistSync {
  onChange: () => void = () => {};
  private state?: SyncState;
  private status: SyncStatus = 'setup';
  private running?: Promise<void>;
  private stopped = false;

  constructor(
    private readonly account: PlaylistAccount,
    private readonly api: YouTubeApi,
    private readonly store: SyncStore,
    private readonly chart: (id: ChartId) => Chart | undefined,
    private readonly report: (event: string, data?: Record<string, unknown>) => void = () => {},
  ) {}

  view(id: ChartId): PlaylistView {
    return { status: this.status, songs: this.state?.playlists[id]?.added.length ?? 0 };
  }

  /** The playlist to open, once it has something to play. */
  async playlistId(id: ChartId): Promise<string | undefined> {
    const playlist = (await this.load()).playlists[id];
    return playlist?.added.length ? playlist.id : undefined;
  }

  stop(): void {
    this.stopped = true;
  }

  async connect(): Promise<void> {
    if (this.status === 'connecting' || this.running) return;
    this.setStatus('connecting');
    try {
      await this.account.connect();
    } catch {
      this.report('google-connect-failed');
      this.setStatus((await this.account.hasClient()) ? 'disconnected' : 'setup');
      return;
    }
    await this.run();
  }

  run(): Promise<void> {
    this.running ??= this.sync().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private setStatus(status: SyncStatus): void {
    this.status = status;
    this.onChange();
  }

  private async load(): Promise<SyncState> {
    if (this.state) return this.state;
    const saved = (await this.store.read().catch(() => undefined)) as
      Partial<SyncState> | undefined;
    const playlists: SyncState['playlists'] = {};
    for (const id of CHART_IDS) {
      const playlist = saved?.playlists?.[id];
      if (typeof playlist?.id === 'string' && Array.isArray(playlist.added))
        playlists[id] = playlist;
    }
    return (this.state ??= { videos: { ...saved?.videos }, playlists });
  }

  private async sync(): Promise<void> {
    const state = await this.load();
    if (!(await this.account.isConnected())) {
      if (this.status !== 'connecting' || !(await this.account.hasClient()))
        this.setStatus((await this.account.hasClient()) ? 'disconnected' : 'setup');
      return;
    }
    this.setStatus('syncing');
    try {
      const work: Work[] = [];
      for (const id of CHART_IDS) {
        const chart = this.chart(id);
        if (chart && state.playlists[id]?.completedDay !== chart.day)
          work.push(await this.prepare(id, chart, state));
      }
      // Alternate between charts so both have their top songs when a daily quota runs out.
      const longest = Math.max(0, ...work.map(({ chart }) => chart.songs.length));
      for (let rank = 0; rank < longest; rank++)
        for (const target of work) {
          if (this.stopped) return;
          const song = target.chart.songs[rank];
          if (song) await this.place(target, song, state);
        }
      for (const target of work) await this.removeOld(target, state);
      this.setStatus('ready');
      if (work.length) this.report('playlists-updated');
    } catch (error) {
      const quota = error instanceof ApiError && error.quota;
      this.report('playlists-paused', { quota });
      if (quota) this.setStatus('waiting');
      else this.setStatus((await this.account.isConnected()) ? 'failed' : 'disconnected');
    }
  }

  private async prepare(id: ChartId, chart: Chart, state: SyncState): Promise<Work> {
    let playlist = state.playlists[id];
    let items: PlaylistItem[] = [];
    if (playlist) {
      try {
        items = await this.api.listItems(playlist.id);
      } catch (error) {
        // The user deleted the playlist: make a new one.
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
        playlist = undefined;
      }
    }
    if (!playlist) {
      playlist = { id: await this.api.createPlaylist(CHARTS[id].title), added: [] };
      state.playlists[id] = playlist;
      await this.store.write(state);
    }
    return { id, chart, playlist, items, kept: new Set(), last: -1 };
  }

  private async place(target: Work, song: Song, state: SyncState): Promise<void> {
    const key = songKey(song);
    if (state.videos[key] === undefined) {
      state.videos[key] = (await this.api.findVideo(song)) ?? null;
      await this.store.write(state);
    }
    const videoId = state.videos[key];
    if (!videoId || target.kept.has(videoId)) return;

    const existing = target.items.findIndex((item) => item.videoId === videoId);
    if (existing >= 0) {
      target.last = Math.max(target.last, existing);
    } else {
      const position = target.last + 1;
      try {
        target.items.splice(
          position,
          0,
          await this.api.addItem(target.playlist.id, videoId, position),
        );
      } catch (error) {
        // One unavailable video must not block the rest of the chart.
        if (
          !(error instanceof ApiError) ||
          !['videoNotFound', 'failedPrecondition'].includes(error.reason)
        )
          throw error;
        state.videos[key] = null;
        await this.store.write(state);
        return;
      }
      target.last = position;
      target.playlist.added.push(videoId);
      await this.store.write(state);
      this.onChange();
    }
    target.kept.add(videoId);
  }

  private async removeOld(target: Work, state: SyncState): Promise<void> {
    const { playlist, kept } = target;
    const own = new Set(playlist.added);
    for (const item of target.items) {
      if (this.stopped) return;
      if (kept.has(item.videoId) || !own.has(item.videoId)) continue;
      await this.api.removeItem(item.id);
    }
    playlist.added = playlist.added.filter((videoId) => kept.has(videoId));
    playlist.completedDay = target.chart.day;
    await this.store.write(state);
  }
}
