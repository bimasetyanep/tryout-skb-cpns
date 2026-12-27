const THEME_KEY = 'skb_cpns_theme';

export function getSavedTheme() {
  return localStorage.getItem(THEME_KEY) || 'system';
}

export function resolveTheme(mode) {
  if (mode === 'dark' || mode === 'light') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(mode = getSavedTheme()) {
  const effective = resolveTheme(mode);
  document.documentElement.setAttribute('data-theme', effective);

  const metaLight = document.querySelector('meta[name="theme-color"]');
  if (metaLight) {
    metaLight.setAttribute('content', effective === 'dark' ? '#0f172a' : '#0f766e');
  }
}

export function setTheme(mode) {
  localStorage.setItem(THEME_KEY, mode);
  applyTheme(mode);
}

export function initTheme() {
  applyTheme(getSavedTheme());
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getSavedTheme() === 'system') applyTheme('system');
  });
}