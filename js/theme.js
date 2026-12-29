// Pushes the interface colours from settings into CSS variables.
import { settings } from './store.js';

const channel = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

export function applyTheme() {
  const root = document.documentElement, light = luminance(settings.bg) > 0.3;
  const set = (k, v) => root.style.setProperty(k, v);
  set('--bg', settings.bg);
  set('--text', settings.text);
  set('--accent', settings.accent);
  set('--accent2', settings.accent2);
  set('--extreme', light ? '#000000' : '#ffffff');
  set('--on-accent', contrast(settings.accent, '#1a1004') >= contrast(settings.accent, '#ffffff') ? '#1a1004' : '#ffffff');
  // A coloured background needs a much lighter wash than pure black to give the same step.
  const tinted = !light && luminance(settings.bg) > 0.001;
  for (const [k, black, tint, pale] of [['--surface', 17, 8, 5], ['--surface-2', 24, 15, 11], ['--line', 34, 26, 24], ['--control-line', 58, 54, 50]]) {
    set(k, `color-mix(in oklab, var(--bg), var(--text) ${light ? pale : tinted ? tint : black}%)`);
  }
  set('--scale', settings.textSize / 100);
  root.classList.toggle('light', light);
  document.querySelector('meta[name=theme-color]').content = settings.bg;
}
