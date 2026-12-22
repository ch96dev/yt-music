import { MUSIC_URL } from '../policy';

export interface Destination {
  url: string;
  // The site's own navigation endpoint: moves between pages without stopping playback.
  endpoint: { searchEndpoint: { query: string } } | { browseEndpoint: { browseId: string } };
}

export function searchDestination(query: string): Destination {
  return {
    url: `${MUSIC_URL}search?q=${encodeURIComponent(query)}`,
    endpoint: { searchEndpoint: { query } },
  };
}

export function playlistDestination(id: string): Destination {
  return {
    url: `${MUSIC_URL}playlist?list=${encodeURIComponent(id)}`,
    endpoint: { browseEndpoint: { browseId: `VL${id}` } },
  };
}

// Genre charts have no playlist and open in the local chart panel: see charts/model.ts.
export const BAR_SHORTCUTS = new Map<string, Destination>([
  // "Top 100 Songs South Korea", the service's own chart.
  ['korea', playlistDestination('PL4fGSI1pDJn6jXS_Tv_N9B8Z0HTRVJE0m')],
  // "My Supermix": the service builds it from the signed-in listening history.
  ['mix', playlistDestination('RDTMAK5uy_kset8DisdE7LSD4TNjEVvrKRTmG7a56sY')],
  ['recommended', { url: MUSIC_URL, endpoint: { browseEndpoint: { browseId: 'FEmusic_home' } } }],
]);

const MAX_QUERY_LENGTH = 200;

export function parseSearchQuery(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_QUERY_LENGTH) return;
  return value.trim() || undefined;
}

// The site may append its own parameters or encode spaces differently.
export function isAtDestination(current: string, destination: Destination): boolean {
  if (!URL.canParse(current)) return false;
  const now = new URL(current);
  const target = new URL(destination.url);
  return (
    now.origin === target.origin &&
    now.pathname === target.pathname &&
    [...target.searchParams].every(([name, value]) => now.searchParams.get(name) === value)
  );
}

export function activeShortcut(current: string): string | undefined {
  for (const [id, destination] of BAR_SHORTCUTS)
    if (isAtDestination(current, destination)) return id;
}
