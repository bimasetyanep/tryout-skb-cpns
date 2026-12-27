import { supabase } from '../lib/supabase.js';
import { state, loadProfile, isAdmin, signOut } from '../lib/store.js';
import { getSavedTheme, setTheme } from '../lib/theme.js';
import { showToast } from '../lib/toast.js';
import { navigate } from '../lib/router.js';

export function renderAccountPage(container) {
  let saving = false;

  function draw() {
    const profile = state.profile;
    const currentTheme = getSavedTheme();
    const fullName = profile?.full_name || '';
    const email = profile?.email || state.user?.email || '';
    const roleLabel = isAdmin() ? 'Admin' : 'Peserta';

    container.innerHTML = `
      <main class="page-container">
        <header class="page-header">
          <div>
            <span class="eyebrow">PENGATURAN</span>
            <h1>Akun Saya</h1>
          </div>
        </header>

        <section class="card stack-md">
          <div class="account-meta">
            <div>
              <div class="muted small-text">Email Terdaftar</div>
              <strong>${escapeHtml(email)}</strong>
            </div>
            <span class="badge ${isAdmin() ? 'badge--teal' : 'badge--neutral'}">${roleLabel}</span>
          </div>

          <form id="profile-form" class="form-stack">
            <div class="field">
              <label for="account-name">Nama Lengkap (tampil di peringkat)</label>
              <input id="account-name" name="fullName" type="text" value="${escapeHtml(fullName)}" required maxlength="80" />
            </div>
            <button type="submit" class="btn btn--primary" ${saving ? 'disabled' : ''}>
              ${saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </form>
        </section>

        <section class="card stack-md">
          <h2>Tampilan</h2>
          <p class="muted small-text">Pilih tema yang paling nyaman di mata saat mengerjakan 100 soal.</p>
          <div class="segmented" role="radiogroup" aria-label="Mode tampilan">
            <button type="button" class="segmented__btn ${currentTheme === 'system' ? 'is-active' : ''}" data-theme-choice="system">Sistem</button>
            <button type="button" class="segmented__btn ${currentTheme === 'light' ? 'is-active' : ''}" data-theme-choice="light">Terang</button>
            <button type="button" class="segmented__btn ${currentTheme === 'dark' ? 'is-active' : ''}" data-theme-choice="dark">Gelap</button>
          </div>
        </section>

        ${
          isAdmin()
            ? `
          <section class="card stack-md">
            <h2>Akses Pengelola</h2>
            <p class="muted small-text">Buat paket tryout, impor soal JSON/CSV bertahap, pratinjau soal, dan terbitkan paket.</p>
            <a href="#/admin" class="btn btn--secondary btn--full">Buka Halaman Admin</a>
          </section>`
            : ''
        }

        <section class="card">
          <button type="button" id="logout-btn" class="btn btn--danger btn--full">Keluar dari Akun</button>
        </section>
      </main>
    `;

    container.querySelector('#profile-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (saving) return;

      const nextName = String(new FormData(e.currentTarget).get('fullName') || '').trim();
      if (!nextName) {
        showToast('Nama lengkap tidak boleh kosong.', 'error');
        return;
      }

      saving = true;
      draw();

      const { error } = await supabase
        .from('profiles')
        .update({ full_name: nextName })
        .eq('id', state.user.id);

      saving = false;
      if (error) {
        showToast(`Gagal menyimpan profil: ${error.message}`, 'error');
      } else {
        await loadProfile(state.user.id);
        showToast('Nama profil berhasil diperbarui.', 'success');
      }
      draw();
    });

    container.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTheme(btn.dataset.themeChoice);
        showToast('Tema tampilan diperbarui.', 'info', 1800);
        draw();
      });
    });

    container.querySelector('#logout-btn')?.addEventListener('click', async () => {
      await signOut();
      showToast('Anda telah keluar.', 'info');
      navigate('/login');
    });
  }

  draw();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}