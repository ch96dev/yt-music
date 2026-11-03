import { ipcRenderer } from 'electron';
import { displayCombination } from '../../shortcuts/key-combination';
import {
  defaultSettings,
  SHORTCUT_ACTIONS,
  type ApplyResult,
  type ShortcutAction,
  type ShortcutErrors,
  type ShortcutSettings,
  type ShortcutSnapshot,
} from '../../shortcuts/settings';
import { connectKeyRecorder } from './key-recorder';

export async function connectShortcutSettings(): Promise<void> {
  const enabled = document.getElementById('enabled') as HTMLInputElement;
  const save = document.getElementById('save') as HTMLButtonElement;
  const reset = document.getElementById('reset') as HTMLButtonElement;
  const message = document.getElementById('message')!;
  const bindings = document.getElementById('bindings')!;
  let snapshot: ShortcutSnapshot;
  let draft: ShortcutSettings = defaultSettings();
  let errors: ShortcutErrors = {};
  let dirty = false;
  let saving = false;
  const rows = new Map<
    ShortcutAction,
    { input: HTMLInputElement; status: HTMLElement; stop: () => void }
  >();

  const showMessage = (text: string, error = false) => {
    message.textContent = text;
    message.classList.toggle('error', error);
  };
  const renderStatus = (id: ShortcutAction) => {
    const row = rows.get(id)!;
    const changed =
      draft.enabled !== snapshot.settings.enabled ||
      draft.bindings[id] !== snapshot.settings.bindings[id];
    row.input.setAttribute('aria-invalid', String(!!errors[id]));
    row.status.classList.toggle(
      'error',
      !!errors[id] || (!changed && snapshot.status[id] === 'unavailable'),
    );
    row.status.textContent =
      errors[id] ||
      (changed
        ? '저장 대기'
        : snapshot.status[id] === 'active'
          ? '사용 중'
          : snapshot.status[id] === 'disabled'
            ? '해제됨'
            : '다른 프로그램에서 사용 중이거나 등록할 수 없습니다.');
  };
  const render = () => {
    enabled.checked = draft.enabled;
    for (const { id } of SHORTCUT_ACTIONS) {
      const row = rows.get(id)!;
      row.input.value = displayCombination(draft.bindings[id]);
      renderStatus(id);
    }
  };
  const change = (id: ShortcutAction, value: string) => {
    draft.bindings[id] = value;
    errors = {};
    dirty = true;
    showMessage('변경한 단축키를 저장·적용해 주세요.');
    render();
  };

  for (const { id, label } of SHORTCUT_ACTIONS) {
    const row = document.createElement('section');
    row.className = 'binding';
    const main = document.createElement('div');
    main.className = 'binding-main';
    const name = document.createElement('label');
    name.htmlFor = `binding-${id}`;
    name.textContent = label;
    const input = document.createElement('input');
    input.id = name.htmlFor;
    input.readOnly = true;
    input.placeholder = '해제됨';
    input.setAttribute('aria-describedby', `status-${id} key-help`);
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = '해제';
    clear.setAttribute('aria-label', `${label} 단축키 해제`);
    clear.addEventListener('click', () => {
      rows.get(id)!.stop();
      change(id, '');
    });
    const status = document.createElement('p');
    status.id = `status-${id}`;
    status.className = 'binding-status';
    const stop = connectKeyRecorder(
      input,
      (value) => change(id, value),
      (text) => {
        errors[id] = text;
        renderStatus(id);
      },
    );
    rows.set(id, { input, status, stop });
    main.append(name, input, clear);
    row.append(main, status);
    bindings.append(row);
  }

  const setSaving = (active: boolean) => {
    saving = active;
    document
      .querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        '#panel-shortcuts input, #panel-shortcuts button, #save, #reset',
      )
      .forEach((control) => {
        control.disabled = active;
      });
    save.textContent = active ? '저장 중…' : '저장·적용';
  };
  enabled.addEventListener('change', () => {
    draft.enabled = enabled.checked;
    dirty = true;
    errors = {};
    showMessage('변경 사항을 저장·적용해 주세요.');
    render();
  });
  reset.addEventListener('click', () => {
    draft = defaultSettings();
    dirty = true;
    errors = {};
    showMessage('기본값을 불러왔습니다. 저장·적용하면 반영됩니다.');
    render();
  });
  document.getElementById('close')!.addEventListener('click', () => window.close());
  save.addEventListener('click', async () => {
    for (const row of rows.values()) row.stop();
    setSaving(true);
    showMessage('단축키를 확인하고 저장하는 중입니다.');
    try {
      const result: ApplyResult = await ipcRenderer.invoke('shortcuts:save', draft);
      if (result.ok) {
        snapshot = result.snapshot;
        draft = structuredClone(snapshot.settings);
        dirty = false;
        errors = {};
        showMessage('저장했습니다. 앱을 다시 실행해도 이 설정을 사용합니다.');
      } else {
        errors = result.errors || {};
        showMessage(result.message, true);
      }
      render();
    } catch {
      showMessage('저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', true);
    } finally {
      setSaving(false);
    }
  });
  ipcRenderer.on('shortcuts:state', (_event, next: ShortcutSnapshot) => {
    snapshot = next;
    if (!dirty && !saving) {
      draft = structuredClone(next.settings);
      render();
    }
  });
  setSaving(true);
  try {
    snapshot = await ipcRenderer.invoke('shortcuts:read');
    draft = structuredClone(snapshot.settings);
    render();
    const failed = Object.values(snapshot.status).some((value) => value === 'unavailable');
    showMessage(
      snapshot.notice ||
        (failed ? '일부 키를 등록하지 못했습니다. 다른 키로 변경하거나 다시 저장해 주세요.' : ''),
      failed,
    );
    setSaving(false);
  } catch {
    showMessage('설정을 불러오지 못했습니다. 이 창을 닫고 다시 열어 주세요.', true);
    (document.getElementById('close') as HTMLButtonElement).disabled = false;
  }
}
