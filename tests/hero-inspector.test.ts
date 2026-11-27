// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initHeroInspector } from '../src/scripts/hero-inspector';
import { FIELD_MODE_EVENT, FIELD_RIPPLE_EVENT } from '../src/scripts/cursor-field';
import { TOGGLE_EVENT } from '../src/scripts/layout-debug';

function renderInspector() {
  document.body.innerHTML = `
    <figure data-hero-inspector>
      <div role="tablist">
        <button type="button" role="tab" aria-selected="true" data-inspector-tab="styles">Styles</button>
        <button type="button" role="tab" aria-selected="false" tabindex="-1" data-inspector-tab="computed">Computed</button>
        <button type="button" role="tab" aria-selected="false" tabindex="-1" data-inspector-tab="layout">Layout</button>
      </div>
      <div data-inspector-panel="styles">
        <div data-hero-photo data-filter="natural"></div>
        <button type="button" data-accent-cycle>amber</button>
        <button type="button" data-accent-pick="cyan" aria-pressed="false"></button>
        <button type="button" data-filter-cycle>natural</button>
        <button type="button" data-physics-cycle>constellation</button>
        <input type="checkbox" data-blueprint-toggle />
      </div>
      <div data-inspector-panel="computed" hidden>
        <div data-box-layer="padding"></div>
        <p data-box-readout></p>
        <span data-telemetry-viewport></span>
        <span data-telemetry-accent></span>
      </div>
      <div data-inspector-panel="layout" hidden>
        <button type="button" data-mode-pick="gravity" aria-pressed="false">Gravity</button>
        <button type="button" data-shockwave-btn>Pulse</button>
        <button type="button" data-blueprint-btn aria-pressed="false">Blueprint</button>
      </div>
    </figure>
  `;
  const root = document.querySelector<HTMLElement>('[data-hero-inspector]')!;
  const cleanup = initHeroInspector(root);
  return { root, cleanup };
}

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute('data-accent');
  document.documentElement.removeAttribute('data-field-mode');
  document.documentElement.className = '';
});

describe('Hero live DevTools Inspector', () => {
  it('switches tabs via click and keyboard arrows', () => {
    const { root, cleanup } = renderInspector();
    const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-inspector-tab]')];
    const panels = [...root.querySelectorAll<HTMLElement>('[data-inspector-panel]')];

    tabs[1].click();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(panels[0].hidden).toBe(true);
    expect(panels[1].hidden).toBe(false);

    tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(panels[2].hidden).toBe(false);
    cleanup();
  });

  it('updates live accent theme, portrait filter and physics mode', () => {
    const { root, cleanup } = renderInspector();
    const onMode = vi.fn();
    window.addEventListener(FIELD_MODE_EVENT, onMode);

    root.querySelector<HTMLButtonElement>('[data-accent-pick="cyan"]')!.click();
    expect(document.documentElement.dataset.accent).toBe('cyan');
    expect(root.querySelector('[data-accent-cycle]')!.textContent).toBe('cyan');

    root.querySelector<HTMLButtonElement>('[data-filter-cycle]')!.click();
    expect(root.querySelector<HTMLElement>('[data-hero-photo]')!.dataset.filter).toBe('duotone');

    root.querySelector<HTMLButtonElement>('[data-mode-pick="gravity"]')!.click();
    expect(onMode).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[data-physics-cycle]')!.textContent).toBe('gravity');

    window.removeEventListener(FIELD_MODE_EVENT, onMode);
    cleanup();
  });

  it('dispatches shockwave ripple and layout blueprint toggle events', () => {
    const { root, cleanup } = renderInspector();
    const onRipple = vi.fn();
    const onBlueprint = vi.fn();
    window.addEventListener(FIELD_RIPPLE_EVENT, onRipple);
    document.addEventListener(TOGGLE_EVENT, onBlueprint);

    root.querySelector<HTMLButtonElement>('[data-shockwave-btn]')!.click();
    expect(onRipple).toHaveBeenCalledTimes(1);

    root.querySelector<HTMLButtonElement>('[data-blueprint-btn]')!.click();
    expect(onBlueprint).toHaveBeenCalledTimes(1);

    window.removeEventListener(FIELD_RIPPLE_EVENT, onRipple);
    document.removeEventListener(TOGGLE_EVENT, onBlueprint);
    cleanup();
  });
});
