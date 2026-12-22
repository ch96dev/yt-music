import { net } from 'electron';
import type { ChartLoader } from '../charts/updater';

const CHART_ENDPOINT = 'https://www.tjmedia.com/legacy/api/topAndHot100';

/** The request the public TJ Media chart page makes. No account data or cookies are sent. */
export const loadTjChart: ChartLoader = async (genre, period) => {
  const response = await net.fetch(CHART_ENDPOINT, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8' },
    body: new URLSearchParams({
      chartType: 'TOP',
      searchStartDate: period.start,
      searchEndDate: period.end,
      strType: genre,
    }).toString(),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Chart request failed: ${response.status}`);
  return response.json();
};
