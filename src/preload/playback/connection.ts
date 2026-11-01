import { ipcRenderer, webFrame } from 'electron';
import { parseCommand } from '../../playback-state';
import { observePlayback } from './observe-playback';
import { runPlayerCommand } from './player-command';
import { readPlaybackState } from './read-state';

export function connectPlayback(): void {
  let last = '';
  let disposed = false;
  let chain = Promise.resolve();

  const publish = (force = false): void => {
    if (disposed) return;
    const state = readPlaybackState();
    const signature = JSON.stringify(state);
    if (force || signature !== last) {
      last = signature;
      ipcRenderer.send('playback:state', state);
    }
  };
  const stopObserving = observePlayback(() => publish());
  const refresh = () => publish(true);
  const onCommand = (_event: unknown, raw: unknown) => {
    const command = parseCommand(raw);
    if (disposed || !command) return;

    chain = chain
      .then(async () => {
        if (disposed) return;
        let ok = false;
        try {
          // Execute only this self-contained operation in the service's page world.
          ok = await webFrame.executeJavaScript(
            `(${runPlayerCommand.toString()})(${JSON.stringify(command)})`,
            true,
          );
        } catch {
          // Rejected play/navigation is reported, never guessed locally.
        }
        if (!disposed) {
          ipcRenderer.send('playback:result', ok === true);
          publish(true);
        }
      })
      .catch(() => {});
  };

  ipcRenderer.on('playback:refresh', refresh);
  ipcRenderer.on('playback:command', onCommand);
  publish(true);
  window.addEventListener(
    'pagehide',
    () => {
      disposed = true;
      stopObserving();
      ipcRenderer.removeListener('playback:refresh', refresh);
      ipcRenderer.removeListener('playback:command', onCommand);
    },
    { once: true },
  );
}
