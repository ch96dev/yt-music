import { session, type Session } from 'electron';
import { SESSION_PARTITION } from '../policy';

export function createBrowserSession(): Session {
  const browserSession = session.fromPartition(SESSION_PARTITION);
  browserSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  browserSession.setPermissionCheckHandler(() => false);
  browserSession.on('will-download', (event) => event.preventDefault());
  return browserSession;
}
