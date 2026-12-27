import { supabase, getAuthRedirectUrl, isSupabaseConfigured } from '../lib/supabase.js';
import { getSavedTheme, setTheme, resolveTheme } from '../lib/theme.js';
import { showToast } from '../lib/toast.js';
import { navigate } from '../lib/router.js';

export function renderLoginPage(container) {
  let mode = 'login'; // 'login' | 'register'
  let busy = false;

  function draw() {
    const activeTheme = resolveTheme(getSavedTheme());

    container.innerHTML = `
      <main class="auth-shell">
        <div class="auth-topbar">
          <div class="brand-inline">
            <span class="brand-mark">SKB</span>
            <div>
              <strong>Tryout SKB CPNS</strong>
              <small>Simulasi 100 Soal · 90 Menit</small>
            </div>
          </div>
          <button type="button" class="btn-icon" id="toggle-theme-btn" aria-label="Ganti mode terang atau gelap" title="Ganti tema">
            ${activeTheme === 'dark' ? '☀️' : '🌙'}
          </button>
        </div>

        <section class="card auth-card">
          ${
            !isSupabaseConfigured
              ? `<div class="alert alert--error">
                  <strong>Konfigurasi Supabase belum diisi.</strong><br/>
                  Buat file <code>.env.local</code> berisi <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code>, lalu muat ulang terminal (<code>npm run dev</code>).
                </div>`
              : ''
          }

          <div class="auth-header">
            <h1>${mode === 'login' ? 'Masuk ke Akun' : 'Daftar Peserta Baru'}</h1>
            <p class="muted">
              ${
                mode === 'login'
                  ? 'Lanjutkan latihan SKB CPNS, pantau nilai terbaik, dan cek peringkat Anda.'
                  : 'Buat akun gratis untuk menyimpan riwayat tryout dan pembahasan soal.'
              }
            </p>
          </div>

          <div class="segmented" role="tablist" aria-label="Pilih mode autentikasi">
            <button type="button" role="tab" aria-selected="${mode === 'login'}" class="segmented__btn ${mode === 'login' ? 'is-active' : ''}" data-mode="login">Masuk</button>
            <button type="button" role="tab" aria-selected="${mode === 'register'}" class="segmented__btn ${mode === 'register' ? 'is-active' : ''}" data-mode="register">Daftar</button>
          </div>

          <button type="button" id="google-login-btn" class="btn btn--outline btn--full" ${busy || !isSupabaseConfigured ? 'disabled' : ''}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9Z"/>
              <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1A12 12 0 0 0 12 24Z"/>
              <path fill="#FBBC05" d="M5.2 14.2a7.2 7.2 0 0 1 0-4.4V6.7H1.2a12 12 0 0 0 0 10.6l4-3.1Z"/>
              <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5C18 1.2 15.2 0 12 0A12 12 0 0 0 1.2 6.7l4 3.1c1-2.9 3.6-5 6.8-5Z"/>
            </svg>
            <span>Lanjutkan dengan Google</span>
          </button>

          <div class="divider"><span>atau dengan email</span></div>

          <form id="auth-form" class="form-stack" novalidate>
            ${
              mode === 'register'
                ? `
              <div class="field">
                <label for="full-name">Nama Lengkap</label>
                <input id="full-name" name="fullName" type="text" autocomplete="name" placeholder="Contoh: Budi Santoso" required />
              </div>`
                : ''
            }

            <div class="field">
              <label for="email">Email</label>
              <input id="email" name="email" type="email" autocomplete="email" placeholder="nama@email.com" required />
            </div>

            <div class="field">
              <label for="password">Kata Sandi</label>
              <input id="password" name="password" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" placeholder="Minimal 6 karakter" minlength="6" required />
            </div>

            <button type="submit" class="btn btn--primary btn--full" ${busy || !isSupabaseConfigured ? 'disabled' : ''}>
              ${busy ? 'Memproses...' : mode === 'login' ? 'Masuk' : 'Daftar Sekarang'}
            </button>
          </form>
        </section>
      </main>
    `;

    container.querySelector('#toggle-theme-btn')?.addEventListener('click', () => {
      const next = resolveTheme(getSavedTheme()) === 'dark' ? 'light' : 'dark';
      setTheme(next);
      draw();
    });

    container.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        draw();
      });
    });

    container.querySelector('#google-login-btn')?.addEventListener('click', async () => {
      if (!supabase || busy) return;
      busy = true;
      draw();

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getAuthRedirectUrl(),
        },
      });

      if (error) {
        busy = false;
        showToast(`Gagal masuk dengan Google: ${error.message}`, 'error');
        draw();
      }
    });

    container.querySelector('#auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!supabase || busy) return;

      const formData = new FormData(e.currentTarget);
      const email = String(formData.get('email') || '').trim();
      const password = String(formData.get('password') || '');
      const fullName = String(formData.get('fullName') || '').trim();

      if (!email || !password) {
        showToast('Email dan kata sandi wajib diisi.', 'error');
        return;
      }

      if (password.length < 6) {
        showToast('Kata sandi minimal 6 karakter.', 'error');
        return;
      }

      if (mode === 'register' && !fullName) {
        showToast('Nama lengkap wajib diisi.', 'error');
        return;
      }

      busy = true;
      draw();

      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        busy = false;
        if (error) {
          showToast(translateAuthError(error.message), 'error');
          draw();
          return;
        }
        showToast('Berhasil masuk. Selamat belajar!', 'success');
        navigate('/tryout');
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: getAuthRedirectUrl(),
            data: { full_name: fullName },
          },
        });
        busy = false;
        if (error) {
          showToast(translateAuthError(error.message), 'error');
          draw();
          return;
        }

        if (data.session) {
          showToast('Pendaftaran berhasil! Selamat datang.', 'success');
          navigate('/tryout');
        } else {
          showToast('Akun dibuat! Cek kotak masuk email Anda untuk konfirmasi.', 'info', 5000);
          mode = 'login';
          draw();
        }
      }
    });
  }

  draw();
}

function translateAuthError(msg) {
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) return 'Email atau kata sandi salah.';
  if (lower.includes('email not confirmed')) return 'Email belum dikonfirmasi. Silakan cek kotak masuk Anda.';
  if (lower.includes('user already registered')) return 'Email ini sudah terdaftar. Silakan masuk.';
  return msg;
}