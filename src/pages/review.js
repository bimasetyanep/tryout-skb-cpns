import { supabase } from '../lib/supabase.js';
import { renderPageSkeleton } from '../components/skeleton.js';
import { showToast } from '../lib/toast.js';

export async function renderReviewPage(container, attemptId) {
  container.innerHTML = renderPageSkeleton();

  const { data, error } = await supabase.rpc('get_attempt_review', {
    p_attempt_id: attemptId,
  });

  if (error || !data) {
    showToast(error?.message || 'Gagal memuat pembahasan soal.', 'error', 4000);
    container.innerHTML = `
      <main class="page-container">
        <section class="card empty-state">
          <h2>Pembahasan belum tersedia</h2>
          <p class="muted">${escapeHtml(error?.message || 'Pastikan ujian sudah dikumpulkan.')}</p>
          <a href="#/riwayat" class="btn btn--primary">Kembali ke Riwayat</a>
        </section>
      </main>`;
    return;
  }

  const items = data.items || [];
  const attempt = data.attempt;
  const topics = [...new Set(items.map((i) => i.topic))].sort();

  let statusFilter = 'all'; // all | correct | wrong | unanswered
  let topicFilter = 'all';

  function draw() {
    const filtered = items.filter((item) => {
      if (topicFilter !== 'all' && item.topic !== topicFilter) return false;
      if (statusFilter === 'correct') return item.is_correct;
      if (statusFilter === 'wrong') return Boolean(item.selected_option) && !item.is_correct;
      if (statusFilter === 'unanswered') return !item.selected_option;
      return true;
    });

    container.innerHTML = `
      <main class="page-container">
        <header class="page-header">
          <div>
            <span class="eyebrow">PEMBAHASAN LENGKAP</span>
            <h1>Pembahasan 100 Soal</h1>
            <p class="muted">Nilai ${attempt.score}/500 · Benar ${attempt.correct_count} · Salah ${attempt.wrong_count} · Kosong ${attempt.unanswered_count}</p>
          </div>
          <a href="#/hasil/${attempt.id}" class="btn btn--outline btn--sm">← Ringkasan Hasil</a>
        </header>

        <section class="card stack-md">
          <div class="filter-bar">
            <button type="button" class="chip ${statusFilter === 'all' ? 'is-active' : ''}" data-rfilter="all">Semua (${items.length})</button>
            <button type="button" class="chip ${statusFilter === 'correct' ? 'is-active' : ''}" data-rfilter="correct">Benar (${attempt.correct_count})</button>
            <button type="button" class="chip ${statusFilter === 'wrong' ? 'is-active' : ''}" data-rfilter="wrong">Salah (${attempt.wrong_count})</button>
            <button type="button" class="chip ${statusFilter === 'unanswered' ? 'is-active' : ''}" data-rfilter="unanswered">Kosong (${attempt.unanswered_count})</button>
          </div>

          <div class="field">
            <label for="review-topic-select">Filter berdasarkan Topik</label>
            <select id="review-topic-select">
              <option value="all">Semua Topik</option>
              ${topics
                .map(
                  (t) =>
                    `<option value="${escapeHtml(t)}" ${topicFilter === t ? 'selected' : ''}>${escapeHtml(t)}</option>`
                )
                .join('')}
            </select>
          </div>
        </section>

        <div class="review-list">
          ${
            filtered.length === 0
              ? `<div class="card empty-state"><p class="muted">Tidak ada soal pada filter ini.</p></div>`
              : filtered
                  .map((item) => {
                    const statusBadge = item.is_correct
                      ? '<span class="badge badge--green">Benar (+5)</span>'
                      : item.selected_option
                      ? '<span class="badge badge--danger">Salah (0)</span>'
                      : '<span class="badge badge--neutral">Kosong (0)</span>';

                    const opts = [
                      { k: 'a', t: item.option_a },
                      { k: 'b', t: item.option_b },
                      { k: 'c', t: item.option_c },
                      { k: 'd', t: item.option_d },
                      { k: 'e', t: item.option_e },
                    ];

                    return `
                      <article class="card review-card">
                        <div class="row-between">
                          <div class="exam-badges">
                            <span class="badge badge--teal">No. ${item.question_number}</span>
                            <span class="badge badge--neutral">${escapeHtml(item.topic)}</span>
                          </div>
                          ${statusBadge}
                        </div>

                        <p class="review-question">${escapeHtml(item.question_text).replaceAll('\n', '<br/>')}</p>

                        <ul class="review-options">
                          ${opts
                            .map((o) => {
                              const isKey = o.k === item.correct_option;
                              const isMine = o.k === item.selected_option;
                              let cls = '';
                              if (isKey) cls = 'is-correct';
                              else if (isMine && !isKey) cls = 'is-wrong';

                              return `
                                <li class="review-opt ${cls}">
                                  <strong>${o.k.toUpperCase()}.</strong>
                                  <span>${escapeHtml(o.t)}</span>
                                  ${isKey ? '<em class="opt-tag">Kunci</em>' : ''}
                                  ${isMine && !isKey ? '<em class="opt-tag">Jawaban Anda</em>' : ''}
                                  ${isMine && isKey ? '<em class="opt-tag">Jawaban Anda ✓</em>' : ''}
                                </li>
                              `;
                            })
                            .join('')}
                        </ul>

                        <div class="review-explanation">
                          <strong>Pembahasan:</strong>
                          <p>${escapeHtml(item.explanation).replaceAll('\n', '<br/>')}</p>
                        </div>
                      </article>
                    `;
                  })
                  .join('')
          }
        </div>
      </main>
    `;

    container.querySelectorAll('[data-rfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        statusFilter = btn.dataset.rfilter;
        draw();
      });
    });

    container.querySelector('#review-topic-select')?.addEventListener('change', (e) => {
      topicFilter = e.target.value;
      draw();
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