export const SETTINGS_TABS = ['startup', 'shortcuts', 'help'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const SETTINGS_COMMANDS = [
  'hide',
  'quit',
  'zoomIn',
  'zoomOut',
  'resetZoom',
  'fullscreen',
  'browser',
] as const;

export function isSettingsCommand(id: unknown): id is (typeof SETTINGS_COMMANDS)[number] {
  return typeof id === 'string' && SETTINGS_COMMANDS.some((command) => command === id);
}

export interface SettingsState {
  appName: string;
  version: string;
}
