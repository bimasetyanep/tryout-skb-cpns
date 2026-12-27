import { supabase } from '../lib/supabase.js';
import { getQueryParams } from '../lib/router.js';
import { renderPageSkeleton } from '../components/skeleton.js';
import { showToast } from '../lib/toast.js';

export async function renderLeaderboardPage(container) {
  container.innerHTML = renderPageSkeleton();

  const { data: packages, error: pkgErr } = await supabase
    .from('packages')
    .select('id, title, jabatan')
    .eq('is_published', true)
    .order('created_at', { ascending: false });

  if (pkgErr) {
    showToast(`Gagal memuat daftar paket: ${pkgErr.message}`, 'error');
    return;
  }

  const pkgList = packages || [];
  if (pkgList.length === 0) {
    container.innerHTML = `
      <main class="page-container">
        <section class="card empty-state">
          <h2>Belum ada paket diterbitkan</h2>
          <p class="muted">Peringkat akan tersedia setelah paket tryout diterbitkan dan dikerjakan peserta.</p>
          <a href="#/tryout" class="btn btn--primary">Kembali ke Tryout</a>
        </section>
      </main>`;
    return;
  }

  const requestedPkg = getQueryParams().get('paket');
  let selectedPkgId = pkgList.some((p) => p.id === requestedPkg) ? requestedPkg : pkgList[0].id;
  let rows = [];
  let loading = true;

  async function loadBoard() {
    loading = true;
    draw();

    const { data, error } = await supabase.rpc('get_package_leaderboard', {
      p_package_id: selectedPkgId,
      p_limit: 100,
    });

    loading = false;
    if (error) {
      showToast(`Gagal memuat peringkat: ${error.message}`, 'error');
      rows = [];
    } else {
      rows = data || [];
    }
    draw();
  }

  function draw() {
    const myRow = rows.find((r) => r.is_current_user);

    container.innerHTML = `
      <main class="page-container">
        <header class="page-header">
          <div>
            <span class="eyebrow">PAPAN PERINGKAT</span>
            <h1>Peringkat Per Paket</h1>
            <p class="muted">Peringkat dihitung <strong>hanya dari percobaan pertama</strong>. Jika nilai sama, durasi tercepat menempati peringkat lebih tinggi.</p>
          </div>
        </header>

        <section class="card">
          <div class="field">
            <label for="lb-pkg-select">Pilih Paket Tryout</label>
            <select id="lb-pkg-select">
              ${pkgList
                .map(
                  (p) =>
                    `<option value="${p.id}" ${p.id === selectedPkgId ? 'selected' : ''}>${escapeHtml(p.title)} — ${escapeHtml(p.jabatan)}</option>`
                )
                .join('')}
            </select>
          </div>
        </section>

        ${
          myRow
            ? `
          <section class="card my-rank-card">
            <div>
              <span class="meta-label">Posisi Anda di Paket Ini</span>
              <strong>Peringkat #${myRow.rank} dari ${rows.length} peserta</strong>
            </div>
            <div class="my-rank-score">
              <strong>${myRow.score}</strong>
              <span class="small-text muted">/ 500 (${formatDuration(myRow.duration_seconds)})</span>
            </div>
          </section>`
            : ''
        }

        <section class="card stack-md">
          ${
            loading
              ? `<p class="muted">Memuat papan peringkat...</p>`
              : rows.length === 0
              ? `<div class="empty-state">
                  <h3>Belum ada peserta di papan peringkat</h3>
                  <p class="muted">Jadilah peserta pertama yang menyelesaikan paket ini!</p>
                  <a href="#/tryout" class="btn btn--primary">Mulai Tryout</a>
                </div>`
              : `<div class="lb-list">
                  ${rows
                    .map((r) => {
                      const medal =
                        Number(r.rank) === 1
                          ? '🥇'
                          : Number(r.rank) === 2
                          ? '🥈'
                          : Number(r.rank) === 3
                          ? '🥉'
                          : `#${r.rank}`;

                      return `
                        <div class="lb-row ${r.is_current_user ? 'is-me' : ''}">
                          <div class="lb-rank">${medal}</div>
                          <div class="lb-user">
                            <strong>${escapeHtml(r.full_name)} ${r.is_current_user ? '<span class="badge badge--teal">Anda</span>' : ''}</strong>
                            <span class="small-text muted">Benar ${r.correct_count}/100 · ${formatDuration(r.duration_seconds)}</span>
                          </div>
                          <div class="lb-score">
                            <strong>${r.score}</strong>
                            <span class="small-text muted">/ 500</span>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </section>
      </main>
    `;

    container.querySelector('#lb-pkg-select')?.addEventListener('change', (e) => {
      selectedPkgId = e.target.value;
      loadBoard();
    });
  }

  await loadBoard();
}

function formatDuration(totalSec) {
  const m = Math.floor((totalSec || 0) / 60);
  const s = (totalSec || 0) % 60;
  return `${m} mnt ${s} dtk`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}