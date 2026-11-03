export const STARTUP_OPTIONS = [
  'openAtLogin',
  'startInTray',
  'openPip',
  'restorePipBounds',
] as const;
export type StartupOption = (typeof STARTUP_OPTIONS)[number];

export interface StartupSettings {
  version: 1;
  openAtLogin: boolean;
  startInTray: boolean;
  openPip: boolean;
  restorePipBounds: boolean;
}

export interface StartupSnapshot {
  settings: StartupSettings;
  loginAvailable: boolean;
  loginDescription: string;
  notice: string;
}

export type StartupResult =
  { ok: true; snapshot: StartupSnapshot } | { ok: false; message: string };

export function defaultStartupSettings(): StartupSettings {
  return {
    version: 1,
    openAtLogin: false,
    startInTray: false,
    openPip: false,
    restorePipBounds: false,
  };
}

export function parseStartupSettings(raw: unknown): StartupSettings | undefined {
  if (!raw || typeof raw !== 'object') return;
  const data = raw as Record<string, unknown>;
  if (data.version !== 1 || STARTUP_OPTIONS.some((key) => typeof data[key] !== 'boolean')) return;
  return {
    version: 1,
    openAtLogin: data.openAtLogin as boolean,
    startInTray: data.startInTray as boolean,
    openPip: data.openPip as boolean,
    restorePipBounds: data.restorePipBounds as boolean,
  };
}
