import { supabase } from '../lib/supabase.js';
import { state, isAdmin } from '../lib/store.js';
import { renderPackageListSkeleton } from '../components/skeleton.js';
import { showToast } from '../lib/toast.js';
import { navigate } from '../lib/router.js';

export async function renderTryoutListPage(container) {
  let filter = 'all'; // all | todo | in_progress | done
  let packages = [];
  let attemptsByPkg = new Map();
  let selectedPkgForGuide = null;

  const displayName = state.profile?.full_name || state.user?.email?.split('@')[0] || 'Peserta';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  container.innerHTML = `
    <main class="page-container">
      <header class="page-header">
        <div>
          <span class="eyebrow">SIMULASI CAT SKB</span>
          <h1>Arena Tryout SKB</h1>
          <p class="muted">Latihan 100 soal dalam 90 menit dengan timer server, pembahasan lengkap, dan peringkat percobaan pertama.</p>
        </div>
        ${
          isAdmin()
            ? `<a href="#/admin" class="btn btn--secondary">Panel Admin</a>`
            : ''
        }
      </header>

      <section class="card profile-strip">
        <div class="profile-strip__left">
          <div class="avatar-circle" aria-hidden="true">${escapeHtml(initials || 'P')}</div>
          <div>
            <div class="profile-strip__label">PESERTA</div>
            <div class="profile-strip__name">
              ${escapeHtml(displayName)}
              ${isAdmin() ? '<span class="badge badge--teal">Admin</span>' : ''}
            </div>
          </div>
        </div>
        <a href="#/akun" class="btn btn--ghost btn--sm">Edit Profil</a>
      </section>

      <section class="rules-strip" aria-label="Aturan ujian SKB">
        <div class="rule-pill"><strong>100</strong><span>Soal</span></div>
        <div class="rule-pill"><strong>90</strong><span>Menit</span></div>
        <div class="rule-pill"><strong>+5 / 0</strong><span>Benar / Salah</span></div>
        <div class="rule-pill"><strong>500</strong><span>Nilai Maks</span></div>
      </section>

      <section class="section-head">
        <h2>Pilih Paket Tryout</h2>
        <div class="filter-bar" role="tablist" aria-label="Filter paket">
          <button type="button" class="chip is-active" data-filter="all">Semua</button>
          <button type="button" class="chip" data-filter="todo">Belum Dikerjakan</button>
          <button type="button" class="chip" data-filter="in_progress">Sedang Berjalan</button>
          <button type="button" class="chip" data-filter="done">Selesai</button>
        </div>
      </section>

      <div id="package-list-root">${renderPackageListSkeleton(3)}</div>
      <div id="guide-modal-root"></div>
    </main>
  `;

  // Pasang event filter
  container.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filter = btn.dataset.filter;
      container.querySelectorAll('[data-filter]').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      renderCards();
    });
  });

  // Ambil data paket dan percobaan peserta secara paralel
  const [pkgRes, attRes] = await Promise.all([
    supabase
      .from('packages')
      .select('id, title, jabatan, description, total_questions, duration_minutes, is_published, created_at')
      .eq('is_published', true)
      .order('created_at', { ascending: false }),
    supabase
      .from('attempts')
      .select('id, package_id, status, score, attempt_number, expires_at, submitted_at')
      .eq('user_id', state.user.id)
      .order('created_at', { ascending: false }),
  ]);

  if (pkgRes.error) {
    showToast(`Gagal memuat daftar paket: ${pkgRes.error.message}`, 'error');
    container.querySelector('#package-list-root').innerHTML = `
      <div class="card empty-state">
        <p>Gagal memuat paket tryout. Periksa koneksi internet Anda lalu muat ulang.</p>
      </div>`;
    return;
  }

  packages = pkgRes.data || [];
  attemptsByPkg = new Map();

  for (const att of attRes.data || []) {
    if (!attemptsByPkg.has(att.package_id)) {
      attemptsByPkg.set(att.package_id, []);
    }
    attemptsByPkg.get(att.package_id).push(att);
  }

  renderCards();

  function getPkgStatus(pkgId) {
    const list = attemptsByPkg.get(pkgId) || [];
    const active = list.find((a) => a.status === 'in_progress');
    const finished = list.filter((a) => a.status === 'submitted' || a.status === 'expired');
    const bestScore = finished.length ? Math.max(...finished.map((a) => a.score || 0)) : null;

    if (active) return { state: 'in_progress', active, bestScore, finishedCount: finished.length };
    if (finished.length) return { state: 'done', active: null, bestScore, finishedCount: finished.length };
    return { state: 'todo', active: null, bestScore: null, finishedCount: 0 };
  }

  function renderCards() {
    const root = container.querySelector('#package-list-root');
    if (!root) return;

    const filtered = packages.filter((pkg) => {
      if (filter === 'all') return true;
      return getPkgStatus(pkg.id).state === filter;
    });

    if (packages.length === 0) {
      root.innerHTML = `
        <div class="card empty-state">
          <h3>Belum ada paket tryout diterbitkan</h3>
          <p class="muted">Paket SKB akan muncul di sini setelah admin mengimpor 100 soal dan menerbitkannya.</p>
          ${isAdmin() ? `<a href="#/admin" class="btn btn--primary">Kelola & Impor Paket di Admin</a>` : ''}
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      root.innerHTML = `
        <div class="card empty-state">
          <p class="muted">Tidak ada paket pada kategori ini.</p>
        </div>
      `;
      return;
    }

    root.innerHTML = `
      <div class="package-grid">
        ${filtered
          .map((pkg) => {
            const info = getPkgStatus(pkg.id);
            const statusBadge =
              info.state === 'in_progress'
                ? '<span class="badge badge--amber">Sedang Berjalan</span>'
                : info.state === 'done'
                ? '<span class="badge badge--green">Selesai</span>'
                : '<span class="badge badge--neutral">Belum Dikerjakan</span>';

            return `
              <article class="card package-card">
                <div class="package-card__top">
                  ${statusBadge}
                  <span class="muted small-text">${pkg.total_questions} soal · ${pkg.duration_minutes} mnt</span>
                </div>
                <h3 class="package-card__title">${escapeHtml(pkg.title)}</h3>
                <p class="package-card__jabatan">${escapeHtml(pkg.jabatan)}</p>
                ${
                  pkg.description
                    ? `<p class="muted small-text package-card__desc">${escapeHtml(pkg.description)}</p>`
                    : ''
                }

                <div class="package-card__meta">
                  <div>
                    <span class="meta-label">Nilai Terbaik</span>
                    <strong class="meta-value">${info.bestScore !== null ? `${info.bestScore} / 500` : '—'}</strong>
                  </div>
                  <div>
                    <span class="meta-label">Percobaan</span>
                    <strong class="meta-value">${info.finishedCount}x</strong>
                  </div>
                </div>

                <div class="package-card__actions">
                  <button type="button" class="btn btn--primary" data-start-pkg="${pkg.id}">
                    ${info.state === 'in_progress' ? 'Lanjutkan Ujian' : info.state === 'done' ? 'Kerjakan Ulang' : 'Mulai Tryout'}
                  </button>
                  <button type="button" class="btn btn--outline" data-rank-pkg="${pkg.id}">Peringkat</button>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;

    root.querySelectorAll('[data-start-pkg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pkg = packages.find((p) => p.id === btn.dataset.startPkg);
        if (pkg) openGuideModal(pkg, getPkgStatus(pkg.id));
      });
    });

    root.querySelectorAll('[data-rank-pkg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate(`/peringkat?paket=${btn.dataset.rankPkg}`);
      });
    });
  }

  function openGuideModal(pkg, info) {
    selectedPkgForGuide = pkg;
    const modalRoot = container.querySelector('#guide-modal-root');
    if (!modalRoot) return;

    modalRoot.innerHTML = `
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="guide-title">
        <div class="card modal-card">
          <div class="modal-head">
            <div>
              <span class="eyebrow">PETUNJUK TRYOUT</span>
              <h2 id="guide-title">${escapeHtml(pkg.title)}</h2>
              <p class="muted small-text">${escapeHtml(pkg.jabatan)}</p>
            </div>
            <button type="button" class="btn-icon" id="close-guide-btn" aria-label="Tutup">✕</button>
          </div>

          <ul class="guide-list">
            <li><strong>Jumlah soal & durasi:</strong> 100 soal pilihan ganda (A–E), waktu pengerjaan 90 menit.</li>
            <li><strong>Sistem penilaian:</strong> Benar <strong>+5 poin</strong>, salah atau kosong <strong>0 poin</strong> (nilai maksimal 500).</li>
            <li><strong>Timer server:</strong> Waktu dihitung dari server dan tetap berjalan meski halaman dimuat ulang. Saat waktu habis, jawaban otomatis dikumpulkan.</li>
            <li><strong>Dukungan offline:</strong> Anda harus online saat menekan mulai. Setelah soal termuat, jawaban tetap tersimpan di perangkat jika sinyal terputus dan akan dikirim ulang saat online (batas toleransi 5 menit setelah waktu habis).</li>
            <li><strong>Peringkat:</strong> Papan peringkat paket hanya menghitung nilai <strong>percobaan pertama</strong>.</li>
          </ul>

          <div class="modal-actions">
            <button type="button" class="btn btn--ghost" id="cancel-guide-btn">Batal</button>
            <button type="button" class="btn btn--primary" id="confirm-start-btn">
              ${info.state === 'in_progress' ? 'Lanjutkan Sekarang' : 'Mulai Ujian Sekarang'}
            </button>
          </div>
        </div>
      </div>
    `;

    const close = () => {
      selectedPkgForGuide = null;
      modalRoot.innerHTML = '';
    };

    modalRoot.querySelector('#close-guide-btn')?.addEventListener('click', close);
    modalRoot.querySelector('#cancel-guide-btn')?.addEventListener('click', close);
    modalRoot.querySelector('.modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-backdrop')) close();
    });

    modalRoot.querySelector('#confirm-start-btn')?.addEventListener('click', () => {
      if (!navigator.onLine) {
        showToast('Anda sedang offline. Sambungkan internet untuk memulai ujian.', 'error');
        return;
      }
      const targetId = selectedPkgForGuide?.id;
      close();
      navigate(`/ujian/${targetId}`);
    });
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}