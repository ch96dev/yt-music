import { ipcRenderer } from 'electron';

export class VolumeControl {
  private dragging = false;
  private pending = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly input: HTMLInputElement,
    private readonly output: HTMLElement,
    private readonly row: HTMLElement,
  ) {
    input.addEventListener('input', () => {
      this.pending = true;
      this.render();
      if (!this.timer) this.timer = setTimeout(() => this.flush(), 40);
    });
    input.addEventListener('change', () => this.flush());
    input.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      row.classList.add('dragging');
      input.setPointerCapture(event.pointerId);
    });
    input.addEventListener('pointerup', () => this.endDrag());
    input.addEventListener('pointercancel', () => this.endDrag());
    input.addEventListener('lostpointercapture', () => this.endDrag());
    window.addEventListener('blur', () => this.endDrag());
  }

  update(value: number, available: boolean): void {
    this.input.disabled = !available;
    if (this.dragging || this.timer) return;
    this.input.value = String(value);
    this.render();
  }

  private render(): void {
    const percentage = `${this.input.value}%`;
    this.output.textContent = percentage;
    this.input.style.setProperty('--fill', percentage);
  }

  private flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.pending) return;
    this.pending = false;
    ipcRenderer.send('pip:command', { type: 'volume', value: Number(this.input.value) });
  }

  private endDrag(): void {
    if (!this.dragging) return;
    this.flush();
    this.dragging = false;
    this.row.classList.remove('dragging');
    // Request real state after the last input instead of snapping to an old one.
    ipcRenderer.send('pip:ready');
  }
}
