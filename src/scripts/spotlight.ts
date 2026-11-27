/**
 * Specular pointer spotlight on `.panel` elements: tracks cursor position
 * relative to the hovered panel and updates `--mx` / `--my` at most once per
 * animation frame. Respects the global cursor-effects gate.
 */

import { whileEffectsEnabled } from './effects';

export function startSpotlight(selector = '.panel'): () => void {
  let active: HTMLElement | null = null;
  let pointer = { x: 0, y: 0 };
  let frame = 0;

  const clear = () => {
    if (active) active.classList.remove('has-spot');
    active = null;
  };

  const paint = () => {
    frame = 0;
    if (!active) return;
    const rect = active.getBoundingClientRect();
    active.style.setProperty('--mx', `${(pointer.x - rect.left).toFixed(1)}px`);
    active.style.setProperty('--my', `${(pointer.y - rect.top).toFixed(1)}px`);
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const panel = (event.target as Element | null)?.closest?.<HTMLElement>(selector) ?? null;
    if (panel !== active) {
      clear();
      active = panel;
      active?.classList.add('has-spot');
    }
    if (!active) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(paint);
  };

  document.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', clear);
  window.addEventListener('blur', clear);

  return () => {
    cancelAnimationFrame(frame);
    frame = 0;
    clear();
    document.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', clear);
    window.removeEventListener('blur', clear);
  };
}

export function initSpotlight(): void {
  whileEffectsEnabled(() => startSpotlight());
}
