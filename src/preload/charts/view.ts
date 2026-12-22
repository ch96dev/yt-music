import { ipcRenderer } from 'electron';
import type { ChartView, Song } from '../../charts/model';
import type { PlaylistView, SyncStatus } from '../../playlists/sync';

let shown = '';

export function showChart(chart: ChartView): void {
  document.getElementById('title')!.textContent = chart.title;
  document.getElementById('status')!.textContent = statusText(chart);
  document.getElementById('retry')!.hidden = chart.status !== 'failed';

  // Status changes must not reset the scroll position or keyboard focus.
  const content = JSON.stringify([chart.title, chart.songs]);
  if (content === shown) return;
  shown = content;
  document.getElementById('songs')!.replaceChildren(...chart.songs.map(songRow));
  document.getElementById('list')!.scrollTop = 0;
}

const PLAYLIST_TEXT: Record<SyncStatus, string> = {
  setup: '재생목록을 만들려면 Google에서 받은 권한 파일(JSON)을 선택하세요.',
  disconnected: 'Google 계정을 연결하면 내 재생목록을 만들고 매일 갱신합니다.',
  connecting: '브라우저에서 Google 계정 연결을 승인하세요.',
  syncing: '재생목록을 만들고 있습니다.',
  waiting: 'YouTube 하루 한도를 다 써서 내일 이어서 채웁니다.',
  failed: '재생목록을 갱신하지 못했습니다. 다음 실행 때 다시 시도합니다.',
  ready: '재생목록이 최신입니다.',
};

export function showPlaylist({ status, songs }: PlaylistView): void {
  document.getElementById('playlist')!.hidden = !songs;
  const connect = document.getElementById('connect')!;
  connect.hidden = status !== 'setup' && status !== 'disconnected';
  connect.textContent = songs ? '다시 연결' : '재생목록 만들기';
  document.getElementById('playlist-status')!.textContent =
    PLAYLIST_TEXT[status] + (songs ? ` (${songs}곡)` : '');
}

function statusText({ day, status, songs }: ChartView): string {
  const source = day ? `TJ미디어 노래방 차트 · ${day} 기준 최근 30일 · ${songs.length}곡` : '';
  if (status === 'loading') return source ? `${source} · 갱신 중` : '차트를 불러오는 중입니다';
  if (status === 'failed')
    return source
      ? `${source} · 갱신하지 못해 지난 목록을 표시합니다`
      : '차트를 불러오지 못했습니다';
  return source;
}

function songRow(song: Song, index: number): HTMLLIElement {
  const row = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  for (const [name, text] of [
    ['rank', String(index + 1)],
    ['song', song.title],
    ['artist', song.artist],
  ]) {
    const cell = document.createElement('span');
    cell.className = name;
    cell.textContent = text;
    button.append(cell);
  }
  button.addEventListener('click', () => ipcRenderer.send('charts:play', index));
  row.append(button);
  return row;
}
