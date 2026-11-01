import { ipcRenderer } from 'electron';

export function preparePipWhenIdle(): void {
  let stopped = false,
    frame = 0,
    idle = 0;
  const schedule = (): void => {
    if (stopped) return;
    // Two frames let the original UI paint and handle input before optional work.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const waitForBudget = (deadline: IdleDeadline): void => {
          if (stopped) return;
          if (deadline.timeRemaining() < 8) {
            idle = requestIdleCallback(waitForBudget);
            return;
          }
          ipcRenderer.send('service:idle');
        };
        // No timeout: never force optional preparation during a busy startup.
        idle = requestIdleCallback(waitForBudget);
      });
    });
  };
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
  window.addEventListener(
    'pagehide',
    () => {
      stopped = true;
      cancelAnimationFrame(frame);
      cancelIdleCallback(idle);
      window.removeEventListener('load', schedule);
    },
    { once: true },
  );
}
