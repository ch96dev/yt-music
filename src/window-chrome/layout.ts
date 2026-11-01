import { MENU_BAR_HEIGHT, TITLE_BAR_HEIGHT } from './theme';

export function chromeLayout(
  width: number,
  height: number,
  fullScreen: boolean,
  menuOpen: boolean,
) {
  const barHeight = Math.min(height, MENU_BAR_HEIGHT + (fullScreen ? 0 : TITLE_BAR_HEIGHT));
  return {
    service: { x: 0, y: barHeight, width, height: Math.max(0, height - barHeight) },
    chrome: { x: 0, y: 0, width, height: menuOpen ? height : barHeight },
  };
}
