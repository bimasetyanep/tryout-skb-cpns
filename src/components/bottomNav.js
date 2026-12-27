const NAV_ITEMS = [
  {
    path: '/tryout',
    label: 'Tryout',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m9 14 2 2 4-4"/></svg>`,
  },
  {
    path: '/riwayat',
    label: 'Riwayat',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  },
  {
    path: '/peringkat',
    label: 'Peringkat',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a1 1 0 0 0-1 1v1a3 3 0 0 0 3 3h1"/><path d="M17 6h3a1 1 0 0 1 1 1v1a3 3 0 0 1-3 3h-1"/></svg>`,
  },
  {
    path: '/akun',
    label: 'Akun',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/></svg>`,
  },
];

export function shouldShowBottomNav(path) {
  if (path === '/login') return false;
  if (path.startsWith('/ujian/')) return false;
  return true;
}

export function renderBottomNav(currentPath) {
  if (!shouldShowBottomNav(currentPath)) return '';

  const links = NAV_ITEMS.map((item) => {
    const active =
      currentPath === item.path ||
      (item.path === '/tryout' && (currentPath === '/' || currentPath.startsWith('/paket/')));
    return `
      <a href="#${item.path}" class="bottom-nav__item ${active ? 'is-active' : ''}" aria-current="${active ? 'page' : 'false'}">
        <span class="bottom-nav__icon">${item.icon}</span>
        <span class="bottom-nav__label">${item.label}</span>
      </a>
    `;
  }).join('');

  return `<nav class="bottom-nav" aria-label="Navigasi utama">${links}</nav>`;
}