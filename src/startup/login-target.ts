import path from 'node:path';

export function loginLaunchTarget(executable: string, exists: (file: string) => boolean) {
  const folder = path.win32.dirname(executable);
  const parent = path.win32.dirname(folder);
  const name = path.win32.basename(executable);
  const updater = path.win32.join(parent, 'Update.exe');
  const stub = path.win32.join(parent, name);
  if (exists(updater)) {
    if (exists(stub)) return { path: stub, args: [] as string[], portable: false };
    return { path: updater, args: ['--processStart', name], portable: false };
  }
  return { path: executable, args: [] as string[], portable: true };
}
