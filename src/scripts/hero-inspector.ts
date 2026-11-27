/**
 * Interactive Hero DevTools Inspector: turns the Styles / Computed / Layout
 * tabs on the hero card into live, playable controls for the portfolio's accent
 * theme, portrait optical filter, background cursor-field physics, CSS box
 * model explorer, and 8px layout blueprint.
 */

import { FIELD_MODE_EVENT, FIELD_RIPPLE_EVENT, THEME_CHANGE_EVENT, type FieldMode } from './cursor-field';
import { TOGGLE_EVENT, layoutDebugOn } from './layout-debug';
import { ACCENT_META, ACCENTS, cycleAccent, getAccent, setAccent, type AccentName } from './theme';

export const PORTRAIT_FILTERS = ['natural', 'duotone', 'blueprint', 'crt'] as const;
export type PortraitFilter = (typeof PORTRAIT_FILTERS)[number];

const FIELD_MODES: readonly FieldMode[] = ['gravity', 'repel', 'constellation'];

export function initHeroInspector(root: HTMLElement | null = document.querySelector('[data-hero-inspector]')): () => void {
  if (!root) return () => {};

  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-inspector-tab]')];
  const panels = [...root.querySelectorAll<HTMLElement>('[data-inspector-panel]')];
  const photo = root.querySelector<HTMLElement>('[data-hero-photo]');
  const accentBtn = root.querySelector<HTMLButtonElement>('[data-accent-cycle]');
  const accentSwatches = [...root.querySelectorAll<HTMLButtonElement>('[data-accent-pick]')];
  const filterBtn = root.querySelector<HTMLButtonElement>('[data-filter-cycle]');
  const physicsBtn = root.querySelector<HTMLButtonElement>('[data-physics-cycle]');
  const modeButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-mode-pick]')];
  const blueprintCheck = root.querySelector<HTMLInputElement>('[data-blueprint-toggle]');
  const blueprintBtn = root.querySelector<HTMLButtonElement>('[data-blueprint-btn]');
  const shockwaveBtn = root.querySelector<HTMLButtonElement>('[data-shockwave-btn]');
  const boxLayers = [...root.querySelectorAll<HTMLElement>('[data-box-layer]')];
  const boxReadout = root.querySelector<HTMLElement>('[data-box-readout]');
  const viewportOut = root.querySelector<HTMLElement>('[data-telemetry-viewport]');
  const pointerOut = root.querySelector<HTMLElement>('[data-telemetry-pointer]');
  const accentOut = root.querySelector<HTMLElement>('[data-telemetry-accent]');

  let filterIndex = 0;
  let currentMode: FieldMode = (document.documentElement.dataset.fieldMode as FieldMode) || 'gravity';

  const selectTab = (name: string) => {
    for (const tab of tabs) {
      const active = tab.dataset.inspectorTab === name;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    for (const panel of panels) {
      panel.hidden = panel.dataset.inspectorPanel !== name;
    }
  };

  const syncAccentUI = () => {
    const accent = getAccent();
    const meta = ACCENT_META[accent];
    if (accentBtn) accentBtn.textContent = meta.label;
    if (accentOut) accentOut.textContent = `${meta.label} (${meta.hex})`;
    for (const swatch of accentSwatches) {
      swatch.setAttribute('aria-pressed', String(swatch.dataset.accentPick === accent));
    }
  };

  const syncModeUI = (mode: FieldMode) => {
    currentMode = mode;
    if (physicsBtn) physicsBtn.textContent = mode;
    for (const btn of modeButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.modePick === mode));
    }
  };

  const setFieldMode = (mode: FieldMode) => {
    syncModeUI(mode);
    window.dispatchEvent(new CustomEvent(FIELD_MODE_EVENT, { detail: { mode } }));
  };

  const syncBlueprintUI = () => {
    const on = layoutDebugOn();
    if (blueprintCheck) blueprintCheck.checked = on;
    if (blueprintBtn) blueprintBtn.setAttribute('aria-pressed', String(on));
  };

  const updateViewport = () => {
    if (viewportOut) viewportOut.textContent = `${window.innerWidth} × ${window.innerHeight}px`;
  };

  const onTabClick = (event: Event) => {
    const tab = (event.currentTarget as HTMLButtonElement).dataset.inspectorTab;
    if (tab) selectTab(tab);
  };

  const onTabKeydown = (event: KeyboardEvent) => {
    const current = tabs.indexOf(event.currentTarget as HTMLButtonElement);
    if (current < 0) return;
    let next = -1;
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next >= 0) {
      event.preventDefault();
      const target = tabs[next];
      if (target.dataset.inspectorTab) selectTab(target.dataset.inspectorTab);
      target.focus();
    }
  };

  const onAccentCycle = () => {
    cycleAccent();
    syncAccentUI();
  };

  const onAccentPick = (event: Event) => {
    const pick = (event.currentTarget as HTMLButtonElement).dataset.accentPick as AccentName | undefined;
    if (pick && ACCENTS.includes(pick)) {
      setAccent(pick);
      syncAccentUI();
    }
  };

  const onFilterCycle = () => {
    filterIndex = (filterIndex + 1) % PORTRAIT_FILTERS.length;
    const next = PORTRAIT_FILTERS[filterIndex];
    if (photo) photo.dataset.filter = next;
    if (filterBtn) filterBtn.textContent = next;
  };

  const onPhysicsCycle = () => {
    const next = FIELD_MODES[(FIELD_MODES.indexOf(currentMode) + 1) % FIELD_MODES.length];
    setFieldMode(next);
  };

  const onModePick = (event: Event) => {
    const pick = (event.currentTarget as HTMLButtonElement).dataset.modePick as FieldMode | undefined;
    if (pick) setFieldMode(pick);
  };

  const onBlueprintToggle = () => {
    document.dispatchEvent(new Event(TOGGLE_EVENT));
    syncBlueprintUI();
  };

  const onShockwave = (event: Event) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    window.dispatchEvent(
      new CustomEvent(FIELD_RIPPLE_EVENT, {
        detail: {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          rings: 3,
        },
      }),
    );
  };

  const onBoxHover = (event: Event) => {
    const layer = (event.currentTarget as HTMLElement).dataset.boxLayer;
    if (!layer || !boxReadout) return;
    const descriptions: Record<string, string> = {
      margin: 'margin: 24px 22px 18px — breathing room inside the card',
      border: 'border: 1px dashed rgba(86, 194, 255, 0.55) — DevTools bounding box',
      padding: 'padding: 6px — optical outline offset around portrait',
      content: 'content: 420 × 480 — responsive WebP portrait (fetchpriority="high")',
    };
    boxReadout.textContent = descriptions[layer] ?? '';
  };

  const onPointerMove = (event: PointerEvent) => {
    if (pointerOut) pointerOut.textContent = `${Math.round(event.clientX)}, ${Math.round(event.clientY)}`;
  };

  const onFieldModeExternal = (event: Event) => {
    const next = (event as CustomEvent<{ mode?: FieldMode }>).detail?.mode;
    if (next) syncModeUI(next);
  };

  const onKeySync = (event: KeyboardEvent) => {
    if (event.key === 'Escape') requestAnimationFrame(syncBlueprintUI);
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', onTabClick);
    tab.addEventListener('keydown', onTabKeydown);
  });
  accentBtn?.addEventListener('click', onAccentCycle);
  accentSwatches.forEach((btn) => btn.addEventListener('click', onAccentPick));
  filterBtn?.addEventListener('click', onFilterCycle);
  physicsBtn?.addEventListener('click', onPhysicsCycle);
  modeButtons.forEach((btn) => btn.addEventListener('click', onModePick));
  blueprintCheck?.addEventListener('change', onBlueprintToggle);
  blueprintBtn?.addEventListener('click', onBlueprintToggle);
  shockwaveBtn?.addEventListener('click', onShockwave);
  boxLayers.forEach((el) => {
    el.addEventListener('mouseenter', onBoxHover);
    el.addEventListener('focus', onBoxHover);
  });

  window.addEventListener('resize', updateViewport, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener(THEME_CHANGE_EVENT, syncAccentUI);
  window.addEventListener(FIELD_MODE_EVENT, onFieldModeExternal);
  document.addEventListener('keydown', onKeySync);

  // Reveal interactive controls only once JS is active.
  root.classList.add('is-live');
  syncAccentUI();
  syncModeUI(currentMode);
  syncBlueprintUI();
  updateViewport();

  return () => {
    tabs.forEach((tab) => {
      tab.removeEventListener('click', onTabClick);
      tab.removeEventListener('keydown', onTabKeydown);
    });
    accentBtn?.removeEventListener('click', onAccentCycle);
    accentSwatches.forEach((btn) => btn.removeEventListener('click', onAccentPick));
    filterBtn?.removeEventListener('click', onFilterCycle);
    physicsBtn?.removeEventListener('click', onPhysicsCycle);
    modeButtons.forEach((btn) => btn.removeEventListener('click', onModePick));
    blueprintCheck?.removeEventListener('change', onBlueprintToggle);
    blueprintBtn?.removeEventListener('click', onBlueprintToggle);
    shockwaveBtn?.removeEventListener('click', onShockwave);
    boxLayers.forEach((el) => {
      el.removeEventListener('mouseenter', onBoxHover);
      el.removeEventListener('focus', onBoxHover);
    });
    window.removeEventListener('resize', updateViewport);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener(THEME_CHANGE_EVENT, syncAccentUI);
    window.removeEventListener(FIELD_MODE_EVENT, onFieldModeExternal);
    document.removeEventListener('keydown', onKeySync);
  };
}
