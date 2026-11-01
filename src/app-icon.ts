import { nativeImage, type NativeImage } from 'electron';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

let loaded: Promise<NativeImage> | undefined;
// Decode once from pixels. Passing ICO paths into Windows native window/tray
// construction caused long synchronous stalls in the installed application.
export function loadAppIcon(): Promise<NativeImage> {
  return (loaded ??= readFile(path.join(__dirname, '../../assets/app.png')).then((buffer) => {
    const icon = nativeImage.createFromBuffer(buffer);
    if (icon.isEmpty()) throw new Error('Invalid application PNG icon');
    return icon;
  }));
}
