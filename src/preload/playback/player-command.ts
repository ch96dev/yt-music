import type { PlaybackCommand } from '../../playback-state';

// Serialized as a function: keep it self-contained (no closure/import references).
export async function runPlayerCommand(command: PlaybackCommand): Promise<boolean> {
  const media = document.querySelector<HTMLMediaElement>(
    '#movie_player video, ytmusic-player video, video, audio',
  );
  if (!media || !(media.currentSrc || media.src) || media.error) return false;
  const api = document.querySelector('#movie_player') as
    | (Element & {
        setVolume?: (volume: number) => void;
        unMute?: () => void;
      })
    | null;
  if (command.type === 'volume' || command.type === 'volume-step') {
    // Calculate steps inside the existing serialized queue, using the current gain.
    const current = media.muted ? 0 : Math.round(media.volume * 100);
    const value =
      command.type === 'volume'
        ? command.value
        : Math.max(0, Math.min(100, current + command.delta));
    if (api?.setVolume) {
      api.setVolume(value);
      if (value > 0) api.unMute?.();
    } else {
      media.volume = value / 100;
      if (value > 0) media.muted = false;
    }
    // YouTube's player API changes audio but does not repaint its player-bar
    // sliders. Update both layouts from the actual resulting gain. Do not fire
    // input/change: that would apply the site's volume curve a second time.
    const actual = media.muted ? 0 : Math.round(media.volume * 100);
    document
      .querySelectorAll<HTMLInputElement>(
        'ytmusic-player-bar #volume-slider, ytmusic-player-bar #expand-volume-slider',
      )
      .forEach((slider) => {
        const step = Number(slider.step) || 0;
        slider.value = String(actual > 0 && actual < step ? step : actual);
      });
    return true;
  }
  if (command.type === 'toggle') {
    if (media.paused || media.ended) {
      // Keep the command queue moving even if a stalled stream never resolves play().
      await Promise.race([
        media.play(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('play timeout')), 2000)),
      ]);
    } else media.pause();
    return true;
  }
  const button = document.querySelector<HTMLElement>(
    `ytmusic-player-bar .${command.type === 'next' ? 'next' : 'previous'}-button`,
  );
  if (!button || button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true')
    return false;
  button.click();
  return true;
}
