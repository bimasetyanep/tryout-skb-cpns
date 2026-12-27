import { supabase } from '../lib/supabase.js';
import { renderPageSkeleton } from '../components/skeleton.js';
import { showToast } from '../lib/toast.js';
import {
  shouldShowInstallCardAfterTryout,
  isIOSDevice,
  canTriggerInstallPrompt,
  triggerInstallPrompt,
} from '../lib/pwaInstall.js';

export async function renderResultPage(container, attemptId) {
  container.innerHTML = renderPageSkeleton();

  const { data: attempt, error } = await supabase
    .from('attempts')
    .select(
      'id, package_id, attempt_number, status, started_at, submitted_at, score, correct_count, wrong_count, unanswered_count, topic_summary, packages(title, jabatan)'
    )
    .eq('id', attemptId)
    .maybeSingle();

  if (error || !attempt) {
    showToast('Data hasil ujian tidak ditemukan.', 'error');
    container.innerHTML = `
      <main class="page-container">
        <section class="card empty-state">
          <h2>Hasil tidak ditemukan</h2>
          <a href="#/tryout" class="btn btn--primary">Kembali ke Daftar Tryout</a>
        </section>
      </main>`;
    return;
  }

  const pkg = Array.isArray(attempt.packages) ? attempt.packages[0] : attempt.packages;
  const topics = Array.isArray(attempt.topic_summary) ? attempt.topic_summary : [];
  const durationSec =
    attempt.started_at && attempt.submitted_at
      ? Math.max(0, Math.floor((new Date(attempt.submitted_at) - new Date(attempt.started_at)) / 1000))
      : 0;
  const accuracy = Math.round(((attempt.correct_count || 0) / 100) * 100);
  const showInstall = shouldShowInstallCardAfterTryout();

  container.innerHTML = `
    <main class="page-container">
      <header class="page-header">
        <div>
          <span class="eyebrow">HASIL TRYOUT SKB</span>
          <h1>${escapeHtml(pkg?.title || 'Paket Tryout')}</h1>
          <p class="muted">${escapeHtml(pkg?.jabatan || '')}</p>
        </div>
        <span class="badge ${attempt.attempt_number === 1 ? 'badge--teal' : 'badge--neutral'}">
          Percobaan #${attempt.attempt_number} ${attempt.attempt_number === 1 ? '· Masuk Peringkat' : ''}
        </span>
      </header>

      <!-- Kartu Skor Utama -->
      <section class="card score-hero">
        <div class="score-hero__main">
          <span class="score-hero__label">Nilai Total SKB</span>
          <div class="score-hero__value">
            <strong>${attempt.score}</strong>
            <span>/ 500</span>
          </div>
          <p class="small-text muted">
            Akurasi ${accuracy}% · Durasi ${formatDuration(durationSec)} ·
            ${attempt.status === 'expired' ? 'Dikumpulkan otomatis (waktu habis)' : 'Dikumpulkan selesai'}
          </p>
        </div>

        <div class="result-stats">
          <div class="result-stat result-stat--green">
            <span>Benar (+5)</span>
            <strong>${attempt.correct_count}</strong>
          </div>
          <div class="result-stat result-stat--danger">
            <span>Salah (0)</span>
            <strong>${attempt.wrong_count}</strong>
          </div>
          <div class="result-stat result-stat--neutral">
            <span>Kosong (0)</span>
            <strong>${attempt.unanswered_count}</strong>
          </div>
        </div>

        <div class="toolbar-wrap">
          <a href="#/pembahasan/${attempt.id}" class="btn btn--primary">Lihat Pembahasan 100 Soal</a>
          <a href="#/peringkat?paket=${attempt.package_id}" class="btn btn--outline">Lihat Peringkat</a>
          <a href="#/tryout" class="btn btn--ghost">Daftar Paket</a>
        </div>
      </section>

      <!-- Tombol Tambah ke Layar Utama (muncul setelah tryout pertama selesai) -->
      ${
        showInstall
          ? `
        <section class="card pwa-install-card" id="pwa-install-card">
          <div>
            <span class="eyebrow">APLIKASI CEPAT (PWA)</span>
            <h3>Pasang Tryout SKB CPNS di Layar Utama</h3>
            ${
              canTriggerInstallPrompt()
                ? `<p class="small-text muted">Buka aplikasi lebih cepat layar penuh tanpa bilah browser dan tetap siap saat sinyal tidak stabil.</p>`
                : isIOSDevice()
                ? `<p class="small-text muted">Untuk pengguna iPhone/iPad (Safari): ketuk ikon <strong>Bagikan (Share ⎋)</strong> di bagian bawah layar, lalu pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.</p>`
                : ''
            }
          </div>
          ${
            canTriggerInstallPrompt()
              ? `<button type="button" class="btn btn--primary" id="install-pwa-btn">Tambah ke Layar Utama</button>`
              : ''
          }
        </section>`
          : ''
      }

      <!-- Rekap Per Topik -->
      <section class="card stack-md">
        <div>
          <h2>Rekap Nilai per Topik</h2>
          <p class="small-text muted">Gunakan rekap ini untuk melihat materi yang sudah kuat dan materi yang perlu diperdalam.</p>
        </div>

        ${
          topics.length === 0
            ? `<p class="muted">Rekap topik belum tersedia.</p>`
            : `<div class="topic-list">
                ${topics
                  .map((t) => {
                    const pct = t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0;
                    return `
                      <div class="topic-row">
                        <div class="row-between">
                          <strong>${escapeHtml(t.topic)}</strong>
                          <span class="badge ${pct >= 75 ? 'badge--green' : pct >= 50 ? 'badge--amber' : 'badge--danger'}">
                            ${t.score} poin (${pct}%)
                          </span>
                        </div>
                        <div class="progress-bar"><span style="width: ${pct}%"></span></div>
                        <div class="small-text muted">
                          Benar ${t.correct} · Salah ${t.wrong} · Kosong ${t.unanswered} (dari ${t.total} soal)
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

  container.querySelector('#install-pwa-btn')?.addEventListener('click', async () => {
    const outcome = await triggerInstallPrompt();
    if (outcome === 'accepted') {
      showToast('Aplikasi sedang dipasang ke layar utama!', 'success');
      container.querySelector('#pwa-install-card')?.remove();
    } else if (outcome === 'dismissed') {
      showToast('Pemasangan dibatalkan. Anda bisa memasangnya lagi nanti.', 'info');
    }
  });
}

function formatDuration(totalSec) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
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