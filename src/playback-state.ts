export interface PlaybackState {
  title: string;
  artist: string;
  artwork: string;
  playing: boolean;
  volume: number;
  available: boolean;
  loading: boolean;
  canPrevious: boolean;
  canNext: boolean;
}
export type PlaybackCommand =
  | { type: 'toggle' | 'previous' | 'next' }
  | { type: 'volume'; value: number }
  | { type: 'volume-step'; delta: -5 | 5 };
export const EMPTY_PLAYBACK: PlaybackState = {
  title: '',
  artist: '',
  artwork: '',
  playing: false,
  volume: 0,
  available: false,
  loading: true,
  canPrevious: false,
  canNext: false,
};

export function parseCommand(raw: unknown): PlaybackCommand | undefined {
  if (!raw || typeof raw !== 'object') return;
  const command = raw as Record<string, unknown>;
  if (command.type === 'toggle' || command.type === 'previous' || command.type === 'next')
    return { type: command.type };
  if (command.type === 'volume-step' && (command.delta === 5 || command.delta === -5))
    return { type: 'volume-step', delta: command.delta };
  if (
    command.type === 'volume' &&
    typeof command.value === 'number' &&
    Number.isFinite(command.value) &&
    command.value >= 0 &&
    command.value <= 100
  ) {
    return { type: 'volume', value: command.value };
  }
}

export function parsePlayback(raw: unknown): PlaybackState | undefined {
  if (!raw || typeof raw !== 'object') return;
  const state = raw as Record<string, unknown>;
  if (
    ['playing', 'available', 'loading', 'canPrevious', 'canNext'].some(
      (key) => typeof state[key] !== 'boolean',
    ) ||
    ['title', 'artist', 'artwork'].some((key) => typeof state[key] !== 'string') ||
    typeof state.volume !== 'number' ||
    !Number.isFinite(state.volume) ||
    state.volume < 0 ||
    state.volume > 100
  )
    return;
  let artwork = '';
  try {
    const url = new URL(state.artwork as string);
    // Covers only, never local files, script/data URLs, or authenticated endpoints.
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      /(^|\.)(ytimg\.com|googleusercontent\.com|ggpht\.com)$/.test(url.hostname)
    )
      artwork = url.href.slice(0, 2048);
  } catch {
    /* Missing artwork uses the placeholder. */
  }
  return {
    title: (state.title as string).slice(0, 512),
    artist: (state.artist as string).slice(0, 512),
    artwork,
    playing: state.playing as boolean,
    volume: state.volume,
    available: state.available as boolean,
    loading: state.loading as boolean,
    canPrevious: state.canPrevious as boolean,
    canNext: state.canNext as boolean,
  };
}
