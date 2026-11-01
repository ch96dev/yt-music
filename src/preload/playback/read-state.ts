import type { PlaybackState } from '../../playback-state';

function isEnabled(element: HTMLElement | null): boolean {
  return (
    !!element &&
    !element.hasAttribute('disabled') &&
    element.getAttribute('aria-disabled') !== 'true'
  );
}

export function readPlaybackState(): PlaybackState {
  const media = document.querySelector<HTMLMediaElement>(
    '#movie_player video, ytmusic-player video, video, audio',
  );
  const bar = document.querySelector('ytmusic-player-bar');
  const title = bar?.querySelector('.title')?.textContent?.trim() || '';
  const artist =
    bar?.querySelector('.byline a, .byline .yt-simple-endpoint')?.textContent?.trim() ||
    bar?.querySelector('.byline')?.textContent?.trim() ||
    '';
  const image = bar?.querySelector<HTMLImageElement>('img');
  const available = !!media && !!(media.currentSrc || media.src) && !media.error;

  return {
    title: title.slice(0, 512),
    artist: artist.slice(0, 512),
    artwork: (image?.currentSrc || image?.src || '').slice(0, 2048),
    playing: available && !media.paused && !media.ended,
    volume: media ? (media.muted ? 0 : Math.round(media.volume * 100)) : 0,
    available,
    loading: !available || media.readyState < 2,
    canPrevious: available && isEnabled(bar?.querySelector('.previous-button') ?? null),
    canNext: available && isEnabled(bar?.querySelector('.next-button') ?? null),
  };
}
