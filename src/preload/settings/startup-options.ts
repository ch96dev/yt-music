import { ipcRenderer } from 'electron';
import {
  STARTUP_OPTIONS,
  defaultStartupSettings,
  type StartupSettings,
  type StartupSnapshot,
  type StartupResult,
} from '../../startup/settings';

export async function connectStartupOptions(): Promise<void> {
  const inputs = new Map(
    STARTUP_OPTIONS.map((key) => [
      key,
      document.getElementById(`startup-${key}`) as HTMLInputElement,
    ]),
  );
  const save = document.getElementById('startup-save') as HTMLButtonElement;
  const reset = document.getElementById('startup-reset') as HTMLButtonElement;
  const message = document.getElementById('startup-message')!;
  let draft: StartupSettings = defaultStartupSettings();
  let loginAvailable = false;
  const report = (text: string, error = false) => {
    message.textContent = text;
    message.classList.toggle('error', error);
  };
  const render = () => {
    for (const [key, input] of inputs) input.checked = draft[key];
  };
  const busy = (active: boolean) => {
    for (const [key, input] of inputs)
      input.disabled = active || (key === 'openAtLogin' && !loginAvailable);
    save.disabled = reset.disabled = active;
    save.textContent = active ? '저장 중…' : '저장·적용';
  };
  const accept = (snapshot: StartupSnapshot) => {
    draft = { ...snapshot.settings };
    loginAvailable = snapshot.loginAvailable;
    document.getElementById('startup-login-hint')!.textContent = snapshot.loginDescription;
    render();
  };
  for (const [key, input] of inputs)
    input.addEventListener('change', () => {
      draft[key] = input.checked;
      report('변경한 설정을 저장·적용해 주세요.');
    });
  reset.addEventListener('click', () => {
    const login = draft.openAtLogin;
    draft = defaultStartupSettings();
    if (!loginAvailable) draft.openAtLogin = login;
    render();
    report('기본값을 불러왔습니다. 저장·적용하면 반영됩니다.');
  });
  save.addEventListener('click', async () => {
    busy(true);
    try {
      const result: StartupResult = await ipcRenderer.invoke('startup:save', draft);
      if (result.ok) {
        accept(result.snapshot);
        report('저장했습니다. 자동 실행은 즉시, 창 시작 방식은 다음 실행부터 적용됩니다.');
      } else report(result.message, true);
    } catch {
      report('저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', true);
    } finally {
      busy(false);
    }
  });
  busy(true);
  try {
    const snapshot: StartupSnapshot = await ipcRenderer.invoke('startup:read');
    accept(snapshot);
    report(snapshot.notice, !!snapshot.notice);
    busy(false);
  } catch {
    report('시작 설정을 불러오지 못했습니다. 창을 닫고 다시 열어 주세요.', true);
  }
}
