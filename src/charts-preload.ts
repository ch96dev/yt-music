import { ipcRenderer } from 'electron';
import type { ChartView } from './charts/model';
import { showChart } from './preload/charts/view';

window.addEventListener('DOMContentLoaded', () => {
  const on = (id: string, channel: string) =>
    document.getElementById(id)!.addEventListener('click', () => ipcRenderer.send(channel));
  on('close', 'charts:close');
  on('retry', 'charts:retry');
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') ipcRenderer.send('charts:close');
  });
  ipcRenderer.on('charts:state', (_event, chart: ChartView) => showChart(chart));
  ipcRenderer.send('charts:ready');
});
