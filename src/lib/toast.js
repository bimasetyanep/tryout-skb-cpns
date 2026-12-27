let toastTimer = null;

export function showToast(message, type = 'info', duration = 3000) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  root.innerHTML = '';
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.setAttribute('role', 'status');
  el.textContent = message;
  root.appendChild(el);

  requestAnimationFrame(() => el.classList.add('toast--visible'));

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('toast--visible');
    setTimeout(() => {
      if (root.contains(el)) root.removeChild(el);
    }, 220);
  }, duration);
}