import { supabase } from '../lib/supabase.js';
import { state } from '../lib/store.js';
import { renderPackageListSkeleton } from '../components/skeleton.js';
import { showToast } from '../lib/toast.js';

export async function renderHistoryPage(container) {
  container.innerHTML = `
    <main class="page-container">
      <header class="page-header">
        <div>
          <span class="eyebrow">CATATAN BELAJAR</span>
          <h1>Riwayat Tryout</h1>
          <p class="muted">Semua percobaan SKB Anda tersimpan rapi beserta akses ke hasil dan pembahasan.</p>
        </div>
      </header>
      <div id="history-root">${renderPackageListSkeleton(3)}</div>
    </main>
  `;

  const { data, error } = await supabase
    .from('attempts')
    .select(
      'id, package_id, attempt_number, status, started_at, submitted_at, score, correct_count, wrong_count, unanswered_count, packages(title, jabatan)'
    )
    .eq('user_id', state.user.id)
    .order('created_at', { ascending: false });

  const root = container.querySelector('#history-root');
  if (!root) return;

  if (error) {
    showToast(`Gagal memuat riwayat: ${error.message}`, 'error');
    root.innerHTML = `<div class="card empty-state"><p class="muted">Gagal memuat data riwayat.</p></div>`;
    return;
  }

  const list = data || [];
  if (list.length === 0) {
    root.innerHTML = `
      <div class="card empty-state">
        <h3>Belum ada riwayat tryout</h3>
        <p class="muted">Mulai paket tryout pertama Anda untuk melihat progres skor dan pembahasan.</p>
        <a href="#/tryout" class="btn btn--primary">Pilih Paket Tryout</a>
      </div>
    `;
    return;
  }

  root.innerHTML = `
    <div class="history-list">
      ${list
        .map((item) => {
          const pkg = Array.isArray(item.packages) ? item.packages[0] : item.packages;
          const isRunning = item.status === 'in_progress';
          const dateLabel = formatDateTime(item.submitted_at || item.started_at);

          return `
            <article class="card history-card">
              <div class="row-between">
                <div class="exam-badges">
                  <span class="badge ${isRunning ? 'badge--amber' : 'badge--green'}">
                    ${isRunning ? 'Sedang Berjalan' : 'Selesai'}
                  </span>
                  <span class="badge ${item.attempt_number === 1 ? 'badge--teal' : 'badge--neutral'}">
                    Percobaan #${item.attempt_number}
                  </span>
                </div>
                <span class="small-text muted">${dateLabel}</span>
              </div>

              <div>
                <h3>${escapeHtml(pkg?.title || 'Paket Tryout')}</h3>
                <p class="small-text muted">${escapeHtml(pkg?.jabatan || '')}</p>
              </div>

              ${
                isRunning
                  ? `<div class="toolbar-wrap">
                      <a href="#/ujian/${item.package_id}" class="btn btn--primary btn--sm">Lanjutkan Ujian</a>
                    </div>`
                  : `<div class="history-summary">
                      <div>
                        <span class="meta-label">Nilai</span>
                        <strong class="history-score">${item.score} / 500</strong>
                      </div>
                      <div class="small-text muted">
                        Benar ${item.correct_count} · Salah ${item.wrong_count} · Kosong ${item.unanswered_count}
                      </div>
                    </div>
                    <div class="toolbar-wrap">
                      <a href="#/hasil/${item.id}" class="btn btn--primary btn--sm">Lihat Hasil</a>
                      <a href="#/pembahasan/${item.id}" class="btn btn--outline btn--sm">Pembahasan</a>
                      <a href="#/peringkat?paket=${item.package_id}" class="btn btn--ghost btn--sm">Peringkat</a>
                    </div>`
              }
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}

function formatDateTime(iso) {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}