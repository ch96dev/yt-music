import type { Song } from '../charts/model';
import { songQuery } from '../charts/model';

export type ApiRequest = (
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  query: Record<string, string>,
  body?: unknown,
) => Promise<{ status: number; body: unknown }>;

export interface PlaylistItem {
  id: string;
  videoId: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`YouTube API ${status} ${reason}`);
  }

  get quota(): boolean {
    return /quota|rateLimit|dailyLimit/i.test(this.reason) || this.status === 429;
  }
}

interface SearchItem {
  id?: { videoId?: string };
  snippet?: { title?: string; channelTitle?: string };
}

const UNWANTED =
  /노래방|karaoke|instrumental|\bMR\b|cover|커버|\blive\b|라이브|직캠|fancam|reaction/i;

/** Prefer the official audio, then an ordinary video over covers, live clips and karaoke. */
export function pickVideo(items: SearchItem[], song: Song): string | undefined {
  const videos = items.filter((item) => item.id?.videoId);
  const wanted = `${song.title} ${song.artist}`;
  const plain = videos.filter(
    ({ snippet }) =>
      UNWANTED.test(wanted) || !UNWANTED.test(`${snippet?.title} ${snippet?.channelTitle}`),
  );
  const best = plain.find(({ snippet }) => snippet?.channelTitle?.endsWith(' - Topic')) ?? plain[0];
  return best?.id?.videoId;
}

export class YouTubeApi {
  constructor(private readonly request: ApiRequest) {}

  private async call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    query: Record<string, string>,
    body?: unknown,
  ): Promise<any> {
    const response = await this.request(method, path, query, body);
    if (response.status >= 200 && response.status < 300) return response.body;
    const error = (response.body as any)?.error;
    throw new ApiError(response.status, String(error?.errors?.[0]?.reason ?? error?.status ?? ''));
  }

  async findVideo(song: Song): Promise<string | undefined> {
    const result = await this.call('GET', 'search', {
      part: 'snippet',
      type: 'video',
      videoCategoryId: '10',
      maxResults: '10',
      q: songQuery(song),
    });
    return pickVideo(result?.items ?? [], song);
  }

  async createPlaylist(title: string): Promise<string> {
    const result = await this.call(
      'POST',
      'playlists',
      { part: 'snippet,status' },
      {
        snippet: { title, description: 'YT Music Player가 노래방 차트로 자동 갱신합니다.' },
        status: { privacyStatus: 'private' },
      },
    );
    return result.id;
  }

  async listItems(playlistId: string): Promise<PlaylistItem[]> {
    const items: PlaylistItem[] = [];
    let pageToken: string | undefined;
    do {
      const page = await this.call('GET', 'playlistItems', {
        part: 'contentDetails',
        maxResults: '50',
        playlistId,
        ...(pageToken && { pageToken }),
      });
      for (const item of page.items ?? [])
        items.push({ id: item.id, videoId: item.contentDetails.videoId });
      pageToken = page.nextPageToken;
    } while (pageToken);
    return items;
  }

  async addItem(playlistId: string, videoId: string, position: number): Promise<PlaylistItem> {
    const result = await this.call(
      'POST',
      'playlistItems',
      { part: 'snippet' },
      { snippet: { playlistId, position, resourceId: { kind: 'youtube#video', videoId } } },
    );
    return { id: result.id, videoId };
  }

  async removeItem(id: string): Promise<void> {
    await this.call('DELETE', 'playlistItems', { id });
  }
}
