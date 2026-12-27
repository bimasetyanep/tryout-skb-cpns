import { supabase } from '../lib/supabase.js';
import { state } from '../lib/store.js';
import { getExamSession, saveExamSession, deleteExamSession } from '../lib/db.js';
import { renderPageSkeleton } from '../components/skeleton.js';
import { showToast } from '../lib/toast.js';
import { navigate } from '../lib/router.js';

const FONT_LEVELS = [90, 100, 115, 130];

export async function renderExamPage(container, packageId) {
  container.innerHTML = renderPageSkeleton();

  let sessionData = null;
  let currentIndex = 0;
  let fontScaleIdx = 1; // 100%
  let mobileMapOpen = false;
  let confirmOpen = false;
  let syncStatus = 'saved'; // 'saved' | 'syncing' | 'offline' | 'error'
  let submitting = false;
  let destroyed = false;

  let timerHandle = null;
  let syncDebounceHandle = null;

  // 1. Muat sesi: coba online dulu via RPC; jika offline, pakai sesi IndexedDB yang sudah termuat
  try {
    const cached = await getExamSession(packageId);

    if (navigator.onLine) {
      const { data, error } = await supabase.rpc('start_or_resume_attempt', {
        p_package_id: packageId,
      });

      if (error) {
        throw new Error(error.message);
      }

      const serverNowMs = new Date(data.server_now).getTime();
      const clockOffsetMs = serverNowMs - Date.now();

      // Gabungkan jawaban server dengan jawaban lokal yang belum tersinkron (jika reload/baru online)
      const answersMap = {};
      for (const a of data.answers || []) {
        answersMap[a.question_id] = {
          selected_option: a.selected_option,
          is_doubtful: Boolean(a.is_doubtful),
          updated_at: Date.now(),
        };
      }

      let dirtyIds = [];
      let pendingSubmit = false;

      if (cached && cached.attemptId === data.attempt.id) {
        for (const qId of cached.dirtyIds || []) {
          if (cached.answers?.[qId]) {
            answersMap[qId] = cached.answers[qId];
            dirtyIds.push(qId);
          }
        }
        pendingSubmit = Boolean(cached.pendingSubmit);
      }

      sessionData = {
        packageId,
        attemptId: data.attempt.id,
        attemptNumber: data.attempt.attempt_number,
        packageMeta: data.package,
        startedAt: data.attempt.started_at,
        expiresAt: data.attempt.expires_at,
        graceDeadline: data.attempt.grace_deadline,
        clockOffsetMs,
        questions: data.questions || [],
        answers: answersMap,
        dirtyIds,
        pendingSubmit,
      };

      await saveExamSession(sessionData);
    } else if (cached && cached.questions?.length > 0) {
      sessionData = cached;
      syncStatus = 'offline';
      showToast('Mode offline aktif. Jawaban disimpan di perangkat dan akan dikirim saat online.', 'info', 4000);
    } else {
      showToast('Ujian harus dimulai dalam keadaan online.', 'error', 4000);
      navigate('/tryout');
      return () => {};
    }
  } catch (err) {
    showToast(`Gagal memulai ujian: ${err.message}`, 'error', 5000);
    navigate('/tryout');
    return () => {};
  }

  if (destroyed) return () => {};

  if (!sessionData.questions || sessionData.questions.length === 0) {
    showToast('Paket ini belum memiliki soal.', 'error');
    navigate('/tryout');
    return () => {};
  }

  // Helper waktu berbasis server
  function getServerNowMs() {
    return Date.now() + (sessionData.clockOffsetMs || 0);
  }

  function getRemainingSeconds() {
    const expiresMs = new Date(sessionData.expiresAt).getTime();
    return Math.max(0, Math.floor((expiresMs - getServerNowMs()) / 1000));
  }

  function getStats() {
    let answered = 0;
    let doubtful = 0;
    for (const q of sessionData.questions) {
      const ans = sessionData.answers[q.id];
      if (ans?.is_doubtful) doubtful += 1;
      if (ans?.selected_option) answered += 1;
    }
    const total = sessionData.questions.length;
    return {
      total,
      answered,
      doubtful,
      unanswered: total - answered,
    };
  }

  function formatCountdown(totalSec) {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  // Daftarkan Background Sync jika didukung browser (cadangan: event 'online')
  async function registerBackgroundSync() {
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      try {
        const reg = await navigator.serviceWorker.ready;
        await reg.sync.register('sync-exam-answers');
      } catch {
        // Fallback otomatis ditangani oleh event 'online'
      }
    }
  }

  // Kirim antrean jawaban dirty ke server via RPC sync_attempt_answers
  async function flushDirtyAnswers() {
    if (!sessionData || destroyed) return;

    if (!navigator.onLine) {
      syncStatus = 'offline';
      updateSyncBadge();
      await registerBackgroundSync();
      return;
    }

    if (sessionData.pendingSubmit) {
      await handleSubmit(true);
      return;
    }

    const dirty = [...new Set(sessionData.dirtyIds || [])];
    if (dirty.length === 0) {
      syncStatus = 'saved';
      updateSyncBadge();
      return;
    }

    syncStatus = 'syncing';
    updateSyncBadge();

    const payload = dirty.map((qId) => ({
      question_id: qId,
      selected_option: sessionData.answers[qId]?.selected_option || null,
      is_doubtful: Boolean(sessionData.answers[qId]?.is_doubtful),
    }));

    const { data, error } = await supabase.rpc('sync_attempt_answers', {
      p_attempt_id: sessionData.attemptId,
      p_answers: payload,
    });

    if (error) {
      if (error.message.includes('otomatis') || error.message.includes('sudah dikumpulkan')) {
        showToast(error.message, 'info', 4500);
        await deleteExamSession(packageId);
        navigate(`/hasil/${sessionData.attemptId}`);
        return;
      }
      syncStatus = navigator.onLine ? 'error' : 'offline';
      updateSyncBadge();
      await registerBackgroundSync();
      return;
    }

    if (data?.server_now) {
      sessionData.clockOffsetMs = new Date(data.server_now).getTime() - Date.now();
    }

    sessionData.dirtyIds = sessionData.dirtyIds.filter((id) => !dirty.includes(id));
    await saveExamSession(sessionData);

    syncStatus = 'saved';
    updateSyncBadge();
  }

  function scheduleSync() {
    if (syncDebounceHandle) clearTimeout(syncDebounceHandle);
    syncDebounceHandle = setTimeout(() => {
      flushDirtyAnswers();
    }, 800);
  }

  async function updateAnswer(questionId, patch) {
    const prev = sessionData.answers[questionId] || {
      selected_option: null,
      is_doubtful: false,
    };

    sessionData.answers[questionId] = {
      ...prev,
      ...patch,
      updated_at: Date.now(),
    };

    if (!sessionData.dirtyIds.includes(questionId)) {
      sessionData.dirtyIds.push(questionId);
    }

    await saveExamSession(sessionData);
    draw();
    scheduleSync();
  }

  async function handleSubmit(isAuto = false) {
    if (submitting || destroyed) return;

    if (!navigator.onLine) {
      sessionData.pendingSubmit = true;
      await saveExamSession(sessionData);
      await registerBackgroundSync();
      syncStatus = 'offline';
      confirmOpen = false;
      draw();
      showToast(
        isAuto
          ? 'Waktu habis saat offline. Sambungkan internet maksimal 5 menit dari sekarang agar jawaban terkirim.'
          : 'Sedang offline. Jawaban disimpan dan akan dikumpulkan otomatis begitu internet tersambung (maks 5 menit setelah waktu habis).',
        'error',
        6000
      );
      return;
    }

    submitting = true;
    confirmOpen = false;
    draw();

    const dirty = [...new Set(sessionData.dirtyIds || [])];
    const finalAnswers = dirty.map((qId) => ({
      question_id: qId,
      selected_option: sessionData.answers[qId]?.selected_option || null,
      is_doubtful: Boolean(sessionData.answers[qId]?.is_doubtful),
    }));

    const { data, error } = await supabase.rpc('submit_attempt', {
      p_attempt_id: sessionData.attemptId,
      p_final_answers: finalAnswers,
    });

    submitting = false;

    if (error) {
      showToast(`Gagal mengumpulkan ujian: ${error.message}`, 'error', 5000);
      draw();
      return;
    }

    await deleteExamSession(packageId);
    localStorage.setItem('skb_first_tryout_done', '1');
    showToast(
      isAuto ? 'Waktu habis! Jawaban Anda otomatis dikumpulkan.' : 'Ujian selesai! Nilai Anda telah dihitung.',
      'success',
      3500
    );
    navigate(`/hasil/${data.id}`);
  }

  function updateSyncBadge() {
    const el = container.querySelector('#sync-status-pill');
    if (!el) return;
    const labels = {
      saved: '✓ Tersimpan',
      syncing: '↻ Menyinkronkan...',
      offline: '⚠ Offline (tersimpan lokal)',
      error: '⚠ Menunggu sinkronisasi',
    };
    el.textContent = labels[syncStatus] || labels.saved;
    el.className = `sync-pill sync-pill--${syncStatus}`;
  }

  function updateTimerUI() {
    if (destroyed || !sessionData) return;
    const remaining = getRemainingSeconds();
    const timerEl = container.querySelector('#exam-timer-val');
    const timerBox = container.querySelector('#exam-timer-box');

    if (timerEl) timerEl.textContent = formatCountdown(remaining);
    if (timerBox) {
      timerBox.classList.toggle('is-warn', remaining <= 600 && remaining > 180);
      timerBox.classList.toggle('is-danger', remaining <= 180);
    }

    if (remaining <= 0 && !submitting) {
      clearInterval(timerHandle);
      handleSubmit(true);
    }
  }

  function renderNumberGrid() {
    return sessionData.questions
      .map((q, idx) => {
        const ans = sessionData.answers[q.id];
        let cls = 'qnum--empty';
        if (ans?.is_doubtful) cls = 'qnum--doubt';
        else if (ans?.selected_option) cls = 'qnum--done';

        const active = idx === currentIndex ? 'is-current' : '';
        return `
          <button
            type="button"
            class="qnum-btn ${cls} ${active}"
            data-jump-idx="${idx}"
            aria-label="Soal nomor ${q.question_number}"
            aria-current="${idx === currentIndex ? 'true' : 'false'}"
          >${q.question_number}</button>
        `;
      })
      .join('');
  }

  function draw() {
    if (destroyed) return;
    const q = sessionData.questions[currentIndex];
    const ans = sessionData.answers[q.id] || { selected_option: null, is_doubtful: false };
    const stats = getStats();
    const progressPct = Math.round((stats.answered / stats.total) * 100);
    const remaining = getRemainingSeconds();
    const fontScale = FONT_LEVELS[fontScaleIdx];
    const displayName = state.profile?.full_name || 'Peserta';

    const syncLabels = {
      saved: '✓ Tersimpan',
      syncing: '↻ Menyinkronkan...',
      offline: '⚠ Offline (tersimpan lokal)',
      error: '⚠ Menunggu sinkronisasi',
    };

    const options = [
      { key: 'a', text: q.option_a },
      { key: 'b', text: q.option_b },
      { key: 'c', text: q.option_c },
      { key: 'd', text: q.option_d },
      { key: 'e', text: q.option_e },
    ];

    container.innerHTML = `
      <div class="exam-page">
        <!-- Header Fokus Kontras Tinggi -->
        <header class="exam-header">
          <div class="exam-header__inner">
            <div class="exam-header__top">
              <div id="exam-timer-box" class="timer-pill ${remaining <= 180 ? 'is-danger' : remaining <= 600 ? 'is-warn' : ''}">
                <span>Sisa waktu</span>
                <strong id="exam-timer-val">${formatCountdown(remaining)}</strong>
              </div>

              <div class="exam-header__right">
                <span id="sync-status-pill" class="sync-pill sync-pill--${syncStatus}">
                  ${syncLabels[syncStatus]}
                </span>
                <button type="button" class="btn btn--sm exam-map-toggle" id="open-map-btn">
                  Daftar Soal (${stats.answered}/${stats.total})
                </button>
              </div>
            </div>

            <div class="exam-header__meta">
              <span>${escapeHtml(displayName)}</span>
              <span>•</span>
              <span>Dijawab <strong>${stats.answered}</strong></span>
              <span>•</span>
              <span>Ragu <strong>${stats.doubtful}</strong></span>
              <span>•</span>
              <span>Kosong <strong>${stats.unanswered}</strong></span>
            </div>

            <div class="exam-progress" aria-label="Progres pengerjaan ${progressPct}%">
              <span style="width: ${progressPct}%"></span>
            </div>
          </div>
        </header>

        <!-- Konten Utama: Soal (Kiri) + Panel Nomor 1-100 (Kanan Desktop) -->
        <main class="exam-body">
          <section class="card exam-card" style="--q-font-scale: ${fontScale}%">
            <div class="exam-card__top">
              <div class="exam-badges">
                <span class="badge badge--teal">No. ${q.question_number} / ${stats.total}</span>
                <span class="badge badge--neutral">${escapeHtml(q.topic)}</span>
              </div>

              <div class="font-controls" aria-label="Ukuran teks soal">
                <button type="button" class="font-btn" id="font-dec" ${fontScaleIdx === 0 ? 'disabled' : ''}>A-</button>
                <span class="small-text muted">${fontScale}%</span>
                <button type="button" class="font-btn" id="font-inc" ${fontScaleIdx === FONT_LEVELS.length - 1 ? 'disabled' : ''}>A+</button>
              </div>
            </div>

            <div class="exam-question-box">
              ${escapeHtml(q.question_text).replaceAll('\n', '<br/>')}
            </div>

            <div class="exam-options" role="radiogroup" aria-label="Pilihan jawaban soal ${q.question_number}">
              ${options
                .map((opt) => {
                  const selected = ans.selected_option === opt.key;
                  return `
                    <button
                      type="button"
                      class="option-card ${selected ? 'is-selected' : ''}"
                      data-select-opt="${opt.key}"
                      role="radio"
                      aria-checked="${selected}"
                    >
                      <span class="option-card__key">${opt.key.toUpperCase()}</span>
                      <span class="option-card__text">${escapeHtml(opt.text)}</span>
                      <span class="option-card__dot" aria-hidden="true"></span>
                    </button>
                  `;
                })
                .join('')}
            </div>

            ${
              ans.selected_option
                ? `<div class="exam-clear-row">
                    <button type="button" class="link-btn" id="clear-answer-btn">Kosongkan pilihan</button>
                  </div>`
                : ''
            }

            <div class="exam-actions">
              <button type="button" class="btn btn--outline" id="prev-btn" ${currentIndex === 0 ? 'disabled' : ''}>
                ← Sebelumnya
              </button>

              <button
                type="button"
                class="btn ${ans.is_doubtful ? 'btn--amber' : 'btn--ghost'}"
                id="doubt-btn"
              >
                ${ans.is_doubtful ? '★ Ragu-ragu' : 'Tandai Ragu-ragu'}
              </button>

              ${
                currentIndex < stats.total - 1
                  ? `<button type="button" class="btn btn--primary" id="next-btn">Berikutnya →</button>`
                  : `<button type="button" class="btn btn--primary" id="finish-from-last-btn">Kumpulkan Ujian</button>`
              }
            </div>
          </section>

          <!-- Panel Nomor 1–100 (Samping di Desktop, Drawer di Ponsel) -->
          <aside class="exam-sidebar ${mobileMapOpen ? 'is-open' : ''}" aria-label="Navigasi nomor soal 1 sampai 100">
            <div class="card exam-sidebar__card">
              <div class="row-between">
                <h3>Navigasi Soal (1–${stats.total})</h3>
                <button type="button" class="btn-icon exam-map-close" id="close-map-btn" aria-label="Tutup daftar soal">✕</button>
              </div>

              <div class="qnum-grid">
                ${renderNumberGrid()}
              </div>

              <div class="qnum-legend">
                <span><i class="dot dot--done"></i> Terjawab (${stats.answered})</span>
                <span><i class="dot dot--doubt"></i> Ragu (${stats.doubtful})</span>
                <span><i class="dot dot--empty"></i> Belum (${stats.unanswered})</span>
              </div>

              <p class="small-text muted desktop-only">
                Pintasan: <strong>A–E</strong> pilih, <strong>←/→</strong> pindah, <strong>R</strong> ragu-ragu.
              </p>

              <button type="button" class="btn btn--danger btn--full" id="open-confirm-btn" ${submitting ? 'disabled' : ''}>
                ${submitting ? 'Mengumpulkan...' : 'Akhiri & Kumpulkan Ujian'}
              </button>
            </div>
          </aside>
        </main>

        ${
          confirmOpen
            ? `
          <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-submit-title">
            <div class="card modal-card">
              <div class="modal-head">
                <h2 id="confirm-submit-title">Kumpulkan Ujian Sekarang?</h2>
                <button type="button" class="btn-icon" id="close-confirm-btn" aria-label="Tutup">✕</button>
              </div>

              <p class="muted">Pastikan Anda sudah memeriksa kembali jawaban sebelum mengumpulkan. Setelah dikumpulkan, jawaban tidak dapat diubah lagi.</p>

              <div class="confirm-stats">
                <div class="confirm-stat"><span>Terjawab</span><strong>${stats.answered}</strong></div>
                <div class="confirm-stat"><span>Ragu-ragu</span><strong>${stats.doubtful}</strong></div>
                <div class="confirm-stat"><span>Belum dijawab</span><strong>${stats.unanswered}</strong></div>
              </div>

              <div class="modal-actions">
                <button type="button" class="btn btn--ghost" id="cancel-confirm-btn">Periksa Lagi</button>
                <button type="button" class="btn btn--primary" id="do-submit-btn" ${submitting ? 'disabled' : ''}>
                  ${submitting ? 'Memproses...' : 'Ya, Kumpulkan'}
                </button>
              </div>
            </div>
          </div>`
            : ''
        }
      </div>
    `;

    bindEvents(q);
  }

  function bindEvents(q) {
    container.querySelectorAll('[data-select-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateAnswer(q.id, { selected_option: btn.dataset.selectOpt });
      });
    });

    container.querySelector('#clear-answer-btn')?.addEventListener('click', () => {
      updateAnswer(q.id, { selected_option: null });
    });

    container.querySelector('#doubt-btn')?.addEventListener('click', () => {
      const curr = Boolean(sessionData.answers[q.id]?.is_doubtful);
      updateAnswer(q.id, { is_doubtful: !curr });
    });

    container.querySelector('#prev-btn')?.addEventListener('click', () => {
      if (currentIndex > 0) {
        currentIndex -= 1;
        draw();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    container.querySelector('#next-btn')?.addEventListener('click', () => {
      if (currentIndex < sessionData.questions.length - 1) {
        currentIndex += 1;
        draw();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    container.querySelector('#finish-from-last-btn')?.addEventListener('click', () => {
      confirmOpen = true;
      draw();
    });

    container.querySelector('#font-dec')?.addEventListener('click', () => {
      if (fontScaleIdx > 0) {
        fontScaleIdx -= 1;
        draw();
      }
    });

    container.querySelector('#font-inc')?.addEventListener('click', () => {
      if (fontScaleIdx < FONT_LEVELS.length - 1) {
        fontScaleIdx += 1;
        draw();
      }
    });

    container.querySelector('#open-map-btn')?.addEventListener('click', () => {
      mobileMapOpen = true;
      draw();
    });

    container.querySelector('#close-map-btn')?.addEventListener('click', () => {
      mobileMapOpen = false;
      draw();
    });

    container.querySelectorAll('[data-jump-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentIndex = Number(btn.dataset.jumpIdx);
        mobileMapOpen = false;
        draw();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    container.querySelector('#open-confirm-btn')?.addEventListener('click', () => {
      mobileMapOpen = false;
      confirmOpen = true;
      draw();
    });

    const closeConfirm = () => {
      confirmOpen = false;
      draw();
    };
    container.querySelector('#close-confirm-btn')?.addEventListener('click', closeConfirm);
    container.querySelector('#cancel-confirm-btn')?.addEventListener('click', closeConfirm);
    container.querySelector('#do-submit-btn')?.addEventListener('click', () => handleSubmit(false));
  }

  // Pintasan keyboard untuk pengguna desktop
  function onKeyDown(e) {
    if (confirmOpen || mobileMapOpen || submitting) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    const key = e.key.toLowerCase();
    const q = sessionData.questions[currentIndex];
    if (!q) return;

    if (['a', 'b', 'c', 'd', 'e'].includes(key)) {
      updateAnswer(q.id, { selected_option: key });
    } else if (key === 'r') {
      const curr = Boolean(sessionData.answers[q.id]?.is_doubtful);
      updateAnswer(q.id, { is_doubtful: !curr });
    } else if (e.key === 'ArrowRight' && currentIndex < sessionData.questions.length - 1) {
      currentIndex += 1;
      draw();
    } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
      currentIndex -= 1;
      draw();
    }
  }

  // Event online (cadangan Background Sync) & saat kembali ke tab
  function onOnline() {
    showToast('Koneksi kembali online. Menyinkronkan jawaban...', 'info', 2500);
    flushDirtyAnswers();
  }

  function onOffline() {
    syncStatus = 'offline';
    updateSyncBadge();
    showToast('Koneksi terputus. Jawaban tetap disimpan aman di perangkat.', 'info', 3500);
  }

  function onSwMessage(event) {
    if (event.data?.type === 'SYNC_EXAM_ANSWERS') {
      flushDirtyAnswers();
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  navigator.serviceWorker?.addEventListener('message', onSwMessage);

  // Jalankan render pertama, sinkronkan sisa antrean offline (jika ada), dan nyalakan timer
  draw();
  flushDirtyAnswers();
  updateTimerUI();
  timerHandle = setInterval(updateTimerUI, 1000);

  // Cleanup saat berpindah halaman
  return () => {
    destroyed = true;
    if (timerHandle) clearInterval(timerHandle);
    if (syncDebounceHandle) clearTimeout(syncDebounceHandle);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    navigator.serviceWorker?.removeEventListener('message', onSwMessage);
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}