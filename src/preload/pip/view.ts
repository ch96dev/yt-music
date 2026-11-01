import { APP_NAME } from '../../app-identity';
import type { PlaybackState } from '../../playback-state';
import { VolumeControl } from './volume-control';

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function createPipView() {
  const toggle = element<HTMLButtonElement>('toggle');
  const previous = element<HTMLButtonElement>('previous');
  const next = element<HTMLButtonElement>('next');
  const cover = element<HTMLImageElement>('cover');
  const title = element('title');
  const artist = element('artist');
  const status = element('status');
  const notice = element('notice');
  const volume = new VolumeControl(
    element<HTMLInputElement>('volume'),
    element('volume-value'),
    element('volume-row'),
  );
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;

  cover.addEventListener('error', () => {
    cover.hidden = true;
  });

  return {
    render(state: PlaybackState): void {
      title.textContent = state.title || (state.available ? '곡 정보 확인 중' : APP_NAME);
      artist.textContent =
        state.artist || (state.available ? '아티스트 정보 없음' : '원본 창에서 음악을 선택하세요');
      title.title = state.title;
      artist.title = state.artist;
      if (cover.getAttribute('src') !== state.artwork) {
        cover.hidden = !state.artwork;
        if (state.artwork) cover.src = state.artwork;
        else cover.removeAttribute('src');
      }

      const toggleLabel = state.playing ? '일시정지' : '재생';
      toggle.dataset.playing = String(state.playing);
      toggle.setAttribute('aria-label', toggleLabel);
      toggle.title = toggleLabel;
      toggle.disabled = !state.available;
      previous.disabled = !state.canPrevious;
      next.disabled = !state.canNext;
      status.textContent = playbackStatus(state);
      volume.update(state.volume, state.available);
    },

    showNotice(message: string): void {
      notice.textContent = message;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        notice.textContent = '';
      }, 3500);
    },
  };
}

function playbackStatus(state: PlaybackState): string {
  if (!state.available) return '재생 대기';
  if (state.loading) return '재생 준비 중';
  return state.playing ? '재생 중' : '일시정지';
}
