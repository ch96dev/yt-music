import path from 'node:path';
import { pathToFileURL } from 'node:url';

const assetsDirectory = path.join(__dirname, '../../assets');

export const ERROR_FILE = path.join(assetsDirectory, 'error.html');
export const ERROR_URL = pathToFileURL(ERROR_FILE).href;
export const PIP_FILE = path.join(assetsDirectory, 'pip.html');
export const PIP_URL = pathToFileURL(PIP_FILE).href;
export const PIP_STYLESHEET = path.join(assetsDirectory, 'pip.css');
export const SERVICE_PRELOAD = path.join(__dirname, 'preload.js');
export const PIP_PRELOAD = path.join(__dirname, 'pip-preload.js');

export const CHROME_FILE = path.join(assetsDirectory, 'chrome.html');
export const CHROME_URL = pathToFileURL(CHROME_FILE).href;
export const CHROME_PRELOAD = path.join(__dirname, 'chrome-preload.js');

export const CHARTS_FILE = path.join(assetsDirectory, 'charts.html');
export const CHARTS_URL = pathToFileURL(CHARTS_FILE).href;
export const CHARTS_PRELOAD = path.join(__dirname, 'charts-preload.js');

export const SETTINGS_FILE = path.join(assetsDirectory, 'settings.html');
export const SETTINGS_URL = pathToFileURL(SETTINGS_FILE).href;
export const SETTINGS_PRELOAD = path.join(__dirname, 'settings-preload.js');
