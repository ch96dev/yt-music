import { ipcRenderer } from 'electron';
import type { ChartView } from './charts/model';
import type { PlaylistView } from './playlists/sync';
import { showChart, showPlaylist } from './preload/charts/view';

window.addEventListener('DOMContentLoaded', () => {
  const on = (id: string, channel: string) =>
    document.getElementById(id)!.addEventListener('click', () => ipcRenderer.send(channel));
  on('close', 'charts:close');
  on('retry', 'charts:retry');
  on('playlist', 'charts:playlist');
  on('connect', 'charts:connect');
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') ipcRenderer.send('charts:close');
  });
  ipcRenderer.on('charts:state', (_event, chart: ChartView, playlist: PlaylistView) => {
    showChart(chart);
    showPlaylist(playlist);
  });
  ipcRenderer.send('charts:ready');
});
