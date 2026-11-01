const MEDIA_EVENTS = [
  'play',
  'playing',
  'pause',
  'ended',
  'volumechange',
  'loadedmetadata',
  'loadeddata',
  'emptied',
  'error',
  'waiting',
  'canplay',
];

export function observePlayback(publish: () => void): () => void {
  let scheduled: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    if (scheduled) return;
    scheduled = setTimeout(() => {
      scheduled = undefined;
      publish();
    }, 100);
  };

  // Media events do not bubble; capture also covers replacement media elements.
  MEDIA_EVENTS.forEach((event) => document.addEventListener(event, publish, true));
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['src', 'disabled', 'aria-disabled'],
  });
  // Covers player changes which do not emit DOM mutations.
  const timer = setInterval(publish, 500);

  return () => {
    clearInterval(timer);
    clearTimeout(scheduled);
    observer.disconnect();
    MEDIA_EVENTS.forEach((event) => document.removeEventListener(event, publish, true));
  };
}
