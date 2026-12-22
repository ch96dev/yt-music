import { ipcRenderer } from 'electron';
import type { ChartView, Song } from '../../charts/model';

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
