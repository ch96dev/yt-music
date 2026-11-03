import { ipcRenderer } from 'electron';
import {
  combinationFromKey,
  displayCombination,
  isAppShortcut,
} from '../../shortcuts/key-combination';

export function connectKeyRecorder(
  input: HTMLInputElement,
  change: (value: string) => void,
  report: (message: string) => void,
) {
  let recording = false;
  let original = '';
  const stop = () => {
    if (!recording) return;
    recording = false;
    input.classList.remove('recording');
    input.value = original;
    report('');
    ipcRenderer.send('shortcuts:capture', false);
  };
  const start = () => {
    if (recording || input.disabled) return;
    recording = true;
    original = input.value;
    input.value = '키 조합을 누르세요…';
    input.classList.add('recording');
    report('');
    ipcRenderer.send('shortcuts:capture', true);
  };
  input.addEventListener('focus', start);
  input.addEventListener('pointerdown', start);
  input.addEventListener('blur', stop);
  window.addEventListener('blur', stop);
  window.addEventListener('pagehide', stop, { once: true });
  input.addEventListener('keydown', (event) => {
    if (!recording) {
      if (event.key === 'Enter') {
        event.preventDefault();
        start();
      }
      return;
    }
    if (event.key === 'Tab') {
      stop();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      stop();
      return;
    }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;
    if (
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      ['Delete', 'Backspace'].includes(event.key)
    ) {
      stop();
      change('');
      return;
    }
    const combination = combinationFromKey(event);
    if (!combination) {
      report('Ctrl·Alt·Win과 함께 사용할 키를 지정해 주세요.');
      return;
    }
    if (isAppShortcut(combination)) {
      report('앱 메뉴에서 사용하는 단축키입니다. 다른 키를 지정해 주세요.');
      return;
    }
    stop();
    input.value = displayCombination(combination);
    change(combination);
  });
  return stop;
}
