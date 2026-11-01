export function connectButtonFeedback(): void {
  const pressedColor = getComputedStyle(document.documentElement)
    .getPropertyValue('--pip-pressed')
    .trim();
  const animations = new Map<HTMLElement, Animation>();

  // Cancel/restart each independent animation without delaying the action.
  document.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
    button.addEventListener('click', () => {
      animations.get(button)?.cancel();
      const animation = button.animate(
        [
          { transform: 'scale(.90)', filter: 'brightness(1.65)', backgroundColor: pressedColor },
          { transform: 'scale(1)', filter: 'brightness(1)' },
        ],
        { duration: 200, easing: 'ease-out' },
      );
      animations.set(button, animation);
      animation.onfinish = () => {
        if (animations.get(button) === animation) animations.delete(button);
      };
    });
  });
}
