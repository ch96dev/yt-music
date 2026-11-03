// Hidden Chromium pages can have no layout yet. The connected app/navigation
// shell is enough there; visible pages must also have a usable layout.
export function isServiceShellReady(doc: Document = document): boolean {
  const app = doc.querySelector('ytmusic-app');
  const navigation = app?.querySelector('ytmusic-nav-bar');
  if (!app?.isConnected || !navigation?.isConnected) return false;
  if (doc.visibilityState === 'hidden') return true;
  return [app, navigation].every((element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return (
      box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
    );
  });
}
