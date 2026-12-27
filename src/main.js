import './styles/main.css';
import { initTheme } from './lib/theme.js';
import { initPwaInstallListener } from './lib/pwaInstall.js';
import { registerServiceWorker } from './lib/registerSW.js';
import { initAuth, state, subscribe, isAdmin } from './lib/store.js';
import { getCurrentPath, matchRoute, navigate } from './lib/router.js';
import { renderBottomNav, shouldShowBottomNav } from './components/bottomNav.js';
import { renderPageSkeleton } from './components/skeleton.js';
import { renderLoginPage } from './pages/login.js';
import { renderTryoutListPage } from './pages/tryoutList.js';
import { renderAccountPage } from './pages/account.js';
import { renderAdminPage } from './pages/admin.js';
import { renderExamPage } from './pages/exam.js';
import { renderResultPage } from './pages/result.js';
import { renderReviewPage } from './pages/review.js';
import { renderHistoryPage } from './pages/history.js';
import { renderLeaderboardPage } from './pages/leaderboard.js';
import { showToast } from './lib/toast.js';

initTheme();
initPwaInstallListener();
registerServiceWorker();

const appEl = document.getElementById('app');
let activeCleanup = null;

async function renderApp() {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }

  if (!state.ready) {
    appEl.innerHTML = renderPageSkeleton();
    return;
  }

  const path = getCurrentPath();

  if (!state.user && path !== '/login') {
    navigate('/login');
    return;
  }

  if (state.user && path === '/login') {
    navigate('/tryout');
    return;
  }

  if (path === '/admin' && !isAdmin()) {
    showToast('Halaman ini khusus untuk admin.', 'error');
    navigate('/tryout');
    return;
  }

  const hasNav = shouldShowBottomNav(path);
  appEl.innerHTML = `
    <div class="app-shell ${hasNav ? 'has-bottom-nav' : ''}">
      <div id="page-root"></div>
      ${renderBottomNav(path)}
    </div>
  `;

  const pageRoot = document.getElementById('page-root');

  if (path === '/login') {
    renderLoginPage(pageRoot);
    return;
  }

  if (path === '/' || path === '/tryout') {
    await renderTryoutListPage(pageRoot);
    return;
  }

  if (path === '/akun') {
    renderAccountPage(pageRoot);
    return;
  }

  if (path === '/admin') {
    await renderAdminPage(pageRoot);
    return;
  }

  const examMatch = matchRoute('/ujian/:packageId', path);
  if (examMatch) {
    activeCleanup = await renderExamPage(pageRoot, examMatch.packageId);
    return;
  }

  const resultMatch = matchRoute('/hasil/:attemptId', path);
  if (resultMatch) {
    await renderResultPage(pageRoot, resultMatch.attemptId);
    return;
  }

  const reviewMatch = matchRoute('/pembahasan/:attemptId', path);
  if (reviewMatch) {
    await renderReviewPage(pageRoot, reviewMatch.attemptId);
    return;
  }

  if (path === '/riwayat') {
    await renderHistoryPage(pageRoot);
    return;
  }

  if (path === '/peringkat') {
    await renderLeaderboardPage(pageRoot);
    return;
  }

  navigate('/tryout');
}

window.addEventListener('hashchange', renderApp);
subscribe(renderApp);
initAuth();