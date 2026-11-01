export const MUSIC_URL = 'https://music.youtube.com/';
export const SESSION_PARTITION = 'persist:youtube-music';
const APP_HOSTS = new Set([
  'music.youtube.com',
  'www.youtube.com',
  'accounts.google.com',
  'accounts.youtube.com',
  'consent.google.com',
  'consent.youtube.com',
  'myaccount.google.com',
]);
export function isAllowedNavigation(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      APP_HOSTS.has(url.hostname)
    );
  } catch {
    return false;
  }
}
export function shouldShowLoadError(code: number, mainFrame: boolean, quitting: boolean): boolean {
  return mainFrame && !quitting && code !== -3;
}
