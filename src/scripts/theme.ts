import { THEME_CHANGE_EVENT } from './cursor-field';

export const ACCENTS = ['amber', 'cyan', 'emerald', 'violet', 'rose'] as const;
export type AccentName = (typeof ACCENTS)[number];

export const ACCENT_META: Record<AccentName, { hex: string; label: string }> = {
  amber: { hex: '#f5a524', label: 'amber' },
  cyan: { hex: '#38bdf8', label: 'cyan' },
  emerald: { hex: '#34d399', label: 'emerald' },
  violet: { hex: '#a78bfa', label: 'violet' },
  rose: { hex: '#fb7185', label: 'rose' },
};

export function getAccent(): AccentName {
  const current = document.documentElement.dataset.accent as AccentName | undefined;
  return current && ACCENTS.includes(current) ? current : 'amber';
}

export function setAccent(accent: AccentName): AccentName {
  if (accent === 'amber') {
    delete document.documentElement.dataset.accent;
  } else {
    document.documentElement.dataset.accent = accent;
  }
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { accent } }));
  return accent;
}

export function cycleAccent(): AccentName {
  const index = ACCENTS.indexOf(getAccent());
  return setAccent(ACCENTS[(index + 1) % ACCENTS.length]);
}
