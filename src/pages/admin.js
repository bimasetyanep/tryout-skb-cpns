import { supabase } from '../lib/supabase.js';
import { state } from '../lib/store.js';
import { showToast } from '../lib/toast.js';
import {
  TEMPLATE_JSON,
  TEMPLATE_CSV,
  buildQuestionGeneratorPrompt,
  parseJsonText,
  parseCsvText,
  validateQuestions,
  downloadTextFile,
} from '../lib/importer.js';

export async function renderAdminPage(container) {
  let packages = [];
  let selectedPkgId = null;
  let existingQuestions = []; // Soal tersimpan di paket terpilih
  let activeTab = 'import'; // 'import' | 'saved'
  let editingPkg = null; // null | package object
  let showPkgModal = false;

  // State impor & pratinjau
  let importMode = 'append'; // 'append' | 'replace'
  let rawText = '';
  let stagedQuestions = []; // Soal hasil parse yang bisa dipratinjau & diedit sebelum simpan
  let editingStagedIdx = null;
  let savingImport = false;

  async function loadPackages() {
    const { data, error } = await supabase
      .from('packages')
      .select('id, title, jabatan, description, total_questions, duration_minutes, is_published, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      showToast(`Gagal memuat daftar paket: ${error.message}`, 'error');
      return;
    }

    packages = data || [];
    if (!selectedPkgId && packages.length > 0) {
      selectedPkgId = packages[0].id;
    } else if (selectedPkgId && !packages.some((p) => p.id === selectedPkgId)) {
      selectedPkgId = packages[0]?.id || null;
    }

    if (selectedPkgId) {
      await loadExistingQuestions(selectedPkgId);
    } else {
      existingQuestions = [];
    }
  }

  async function loadExistingQuestions(pkgId) {
    const { data, error } = await supabase
      .from('questions')
      .select('id, question_number, topic, question_text, option_a, option_b, option_c, option_d, option_e, answer_keys(correct_option, explanation)')
      .eq('package_id', pkgId)
      .order('question_number', { ascending: true });

    if (error) {
      showToast(`Gagal memuat soal paket: ${error.message}`, 'error');
      existingQuestions = [];
      return;
    }
    existingQuestions = data || [];
  }

  function getSelectedPkg() {
    return packages.find((p) => p.id === selectedPkgId) || null;
  }

  function draw() {
    const pkg = getSelectedPkg();
    const existingTexts = existingQuestions.map((q) => q.question_text);
    const validation = stagedQuestions.length
      ? validateQuestions(stagedQuestions, existingTexts, importMode === 'replace')
      : null;

    container.innerHTML = `
      <main class="page-container">
        <header class="page-header">
          <div>
            <span class="eyebrow">PANEL ADMIN</span>
            <h1>Kelola Paket & Impor Soal</h1>
            <p class="muted">Buat paket draf, impor soal bertahap (mis. 4 × 25 soal), lalu terbitkan saat tepat 100 soal.</p>
          </div>
          <button type="button" class="btn btn--primary" id="new-pkg-btn">+ Buat Paket</button>
        </header>

        <!-- Daftar Paket -->
        <section class="card stack-md">
          <div class="row-between">
            <h2>Daftar Paket (${packages.length})</h2>
            <a href="#/tryout" class="btn btn--ghost btn--sm">Lihat Tampilan Peserta</a>
          </div>

          ${
            packages.length === 0
              ? `<div class="empty-inline">
                  <p class="muted">Belum ada paket. Klik <strong>+ Buat Paket</strong> untuk memulai paket draf pertama.</p>
                </div>`
              : `<div class="admin-pkg-list">
                  ${packages
                    .map((p) => {
                      const isSel = p.id === selectedPkgId;
                      const pct = Math.min(100, Math.round((p.total_questions / 100) * 100));
                      const canPublish = p.total_questions === 100;
                      return `
                        <div class="admin-pkg-item ${isSel ? 'is-selected' : ''}" data-select-pkg="${p.id}">
                          <div class="admin-pkg-item__main">
                            <div class="admin-pkg-item__top">
                              <strong>${escapeHtml(p.title)}</strong>
                              <span class="badge ${p.is_published ? 'badge--green' : 'badge--amber'}">
                                ${p.is_published ? 'Terbit' : 'Draf'}
                              </span>
                            </div>
                            <div class="small-text muted">${escapeHtml(p.jabatan)}</div>
                            <div class="progress-wrap">
                              <div class="progress-bar"><span style="width: ${pct}%"></span></div>
                              <span class="small-text"><strong>${p.total_questions}</strong>/100 soal</span>
                            </div>
                          </div>

                          <div class="admin-pkg-item__actions">
                            <button
                              type="button"
                              class="btn btn--sm ${p.is_published ? 'btn--outline' : 'btn--primary'}"
                              data-toggle-publish="${p.id}"
                              ${!p.is_published && !canPublish ? 'disabled title="Harus tepat 100 soal untuk diterbitkan"' : ''}
                            >
                              ${p.is_published ? 'Sembunyikan' : 'Terbitkan'}
                            </button>
                            <button type="button" class="btn btn--ghost btn--sm" data-edit-pkg="${p.id}">Ubah</button>
                            <button type="button" class="btn btn--danger btn--sm" data-delete-pkg="${p.id}">Hapus</button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </section>

        <!-- Area Impor & Soal Paket Terpilih -->
        ${
          pkg
            ? `
          <section class="card stack-md">
            <div class="row-between">
              <div>
                <span class="eyebrow">PAKET AKTIF</span>
                <h2>${escapeHtml(pkg.title)} — ${escapeHtml(pkg.jabatan)}</h2>
                <p class="small-text muted">
                  Tersimpan: <strong>${pkg.total_questions} / 100 soal</strong>
                  ${pkg.total_questions < 100 ? `· Sisa ${100 - pkg.total_questions} soal lagi agar bisa diterbitkan.` : '· Siap diterbitkan!'}
                </p>
              </div>
            </div>

            <div class="segmented" role="tablist">
              <button type="button" class="segmented__btn ${activeTab === 'import' ? 'is-active' : ''}" data-tab="import">
                Impor JSON / CSV
              </button>
              <button type="button" class="segmented__btn ${activeTab === 'saved' ? 'is-active' : ''}" data-tab="saved">
                Soal Tersimpan (${existingQuestions.length})
              </button>
            </div>

            ${activeTab === 'import' ? renderImportPanel(pkg, validation) : renderSavedQuestionsPanel()}
          </section>
        `
            : ''
        }

        ${showPkgModal ? renderPkgModal(editingPkg) : ''}
      </main>
    `;

    bindEvents(pkg, validation);
  }

  function renderImportPanel(pkg, validation) {
    return `
      <div class="stack-md">
        <!-- Alat Bantu Template & Prompt -->
        <div class="toolbar-wrap">
          <button type="button" class="btn btn--outline btn--sm" id="dl-json-tpl">Unduh Template JSON</button>
          <button type="button" class="btn btn--outline btn--sm" id="dl-csv-tpl">Unduh Template CSV</button>
          <button type="button" class="btn btn--secondary btn--sm" id="copy-prompt-btn">Salin Prompt Pembuat Soal</button>
        </div>

        <!-- Mode Impor -->
        <div class="field">
          <label>Mode Penyimpanan ke Paket</label>
          <div class="radio-row">
            <label class="radio-pill">
              <input type="radio" name="importMode" value="append" ${importMode === 'append' ? 'checked' : ''} />
              <span>Tambah bertahap (tersimpan ${pkg.total_questions} soal)</span>
            </label>
            <label class="radio-pill">
              <input type="radio" name="importMode" value="replace" ${importMode === 'replace' ? 'checked' : ''} />
              <span>Timpa semua soal paket ini</span>
            </label>
          </div>
        </div>

        <!-- Unggah File -->
        <div class="field">
          <label for="file-import-input">Unggah File <code>.json</code> atau <code>.csv</code></label>
          <input id="file-import-input" type="file" accept=".json,.csv,application/json,text/csv" />
        </div>

        <!-- Atau Tempel JSON -->
        <div class="field">
          <label for="raw-json-input">Atau Tempel JSON / CSV Langsung</label>
          <textarea id="raw-json-input" rows="7" placeholder='Tempel JSON format {"judul":"...","jabatan":"...","soal":[...]} atau teks CSV di sini...'>${escapeHtml(rawText)}</textarea>
        </div>

        <div class="toolbar-wrap">
          <button type="button" class="btn btn--primary" id="parse-btn">Validasi & Pratinjau Soal</button>
          ${
            stagedQuestions.length > 0
              ? `<button type="button" class="btn btn--ghost" id="clear-staged-btn">Bersihkan Pratinjau</button>`
              : ''
          }
        </div>

        <!-- Hasil Validasi -->
        ${validation ? renderValidationBox(validation) : ''}

        <!-- Pratinjau & Edit Soal Sebelum Simpan -->
        ${stagedQuestions.length > 0 ? renderStagedPreview(validation) : ''}
      </div>
    `;
  }

  function renderValidationBox(v) {
    if (v.isValid) {
      return `
        <div class="alert alert--success">
          <strong>Validasi lolos!</strong> ${v.totalCount} soal siap disimpan
          (total soal paket akan menjadi <strong>${v.projectedTotal} / 100</strong>).
        </div>
      `;
    }

    return `
      <div class="alert alert--error stack-sm">
        <strong>Ditemukan kesalahan validasi — perbaiki soal di pratinjau sebelum menyimpan:</strong>
        ${v.quotaError ? `<div>• ${escapeHtml(v.quotaError)}</div>` : ''}
        ${
          v.errors.length > 0
            ? `<ul class="error-list">
                ${v.errors
                  .map(
                    (e) =>
                      `<li><strong>${escapeHtml(e.rowLabel)}:</strong> ${escapeHtml(e.reasons.join('; '))}</li>`
                  )
                  .join('')}
              </ul>`
            : ''
        }
      </div>
    `;
  }

  function renderStagedPreview(v) {
    const errorIndexSet = new Set(v.errors.map((e) => e.index));

    return `
      <div class="stack-md">
        <div class="row-between">
          <h3>Pratinjau Soal (${stagedQuestions.length} soal)</h3>
          <button
            type="button"
            class="btn btn--primary"
            id="save-staged-btn"
            ${!v.isValid || savingImport ? 'disabled' : ''}
          >
            ${savingImport ? 'Menyimpan...' : `Simpan ${stagedQuestions.length} Soal ke Paket`}
          </button>
        </div>

        <div class="preview-list">
          ${stagedQuestions
            .map((q, idx) => {
              const hasErr = errorIndexSet.has(idx);
              const isEditing = editingStagedIdx === idx;

              if (isEditing) {
                return `
                  <form class="preview-card preview-card--editing" data-edit-staged-form="${idx}">
                    <div class="row-between">
                      <strong>Edit Soal Pratinjau #${idx + 1}</strong>
                      <button type="button" class="btn btn--ghost btn--sm" data-cancel-staged-edit>Batal</button>
                    </div>
                    <div class="field">
                      <label>Topik</label>
                      <input name="topik" type="text" value="${escapeHtml(q.topik)}" required />
                    </div>
                    <div class="field">
                      <label>Pertanyaan</label>
                      <textarea name="pertanyaan" rows="3" required>${escapeHtml(q.pertanyaan)}</textarea>
                    </div>
                    ${['a', 'b', 'c', 'd', 'e']
                      .map(
                        (k) => `
                        <div class="field">
                          <label>Opsi ${k.toUpperCase()}</label>
                          <input name="opsi_${k}" type="text" value="${escapeHtml(q.opsi[k])}" required />
                        </div>`
                      )
                      .join('')}
                    <div class="field">
                      <label>Kunci Jawaban</label>
                      <select name="kunci">
                        ${['a', 'b', 'c', 'd', 'e']
                          .map(
                            (k) =>
                              `<option value="${k}" ${q.kunci === k ? 'selected' : ''}>${k.toUpperCase()}</option>`
                          )
                          .join('')}
                      </select>
                    </div>
                    <div class="field">
                      <label>Pembahasan</label>
                      <textarea name="pembahasan" rows="3" required>${escapeHtml(q.pembahasan)}</textarea>
                    </div>
                    <button type="submit" class="btn btn--primary btn--sm">Terapkan Perubahan</button>
                  </form>
                `;
              }

              return `
                <article class="preview-card ${hasErr ? 'preview-card--error' : ''}">
                  <div class="row-between">
                    <div>
                      <span class="badge ${hasErr ? 'badge--danger' : 'badge--teal'}">
                        #${idx + 1} · ${escapeHtml(q.topik || 'Tanpa Topik')}
                      </span>
                      <span class="badge badge--neutral">Kunci: ${escapeHtml((q.kunci || '?').toUpperCase())}</span>
                    </div>
                    <div class="toolbar-wrap">
                      <button type="button" class="btn btn--ghost btn--sm" data-open-staged-edit="${idx}">Edit</button>
                      <button type="button" class="btn btn--danger btn--sm" data-remove-staged="${idx}">Hapus</button>
                    </div>
                  </div>
                  <p class="preview-question">${escapeHtml(q.pertanyaan || '(Pertanyaan kosong)')}</p>
                  <ul class="preview-opts">
                    ${['a', 'b', 'c', 'd', 'e']
                      .map(
                        (k) => `
                        <li class="${q.kunci === k ? 'is-key' : ''}">
                          <strong>${k.toUpperCase()}.</strong> ${escapeHtml(q.opsi[k] || '(kosong)')}
                        </li>`
                      )
                      .join('')}
                  </ul>
                  <div class="preview-exp small-text muted">
                    <strong>Pembahasan:</strong> ${escapeHtml(q.pembahasan || '(kosong)')}
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderSavedQuestionsPanel() {
    if (existingQuestions.length === 0) {
      return `<p class="muted">Belum ada soal tersimpan di paket ini. Gunakan tab <strong>Impor JSON / CSV</strong> untuk menambahkan soal.</p>`;
    }

    return `
      <div class="stack-md">
        <div class="row-between">
          <span class="small-text muted">Menampilkan ${existingQuestions.length} soal tersimpan.</span>
          <button type="button" class="btn btn--danger btn--sm" id="delete-all-q-btn">Hapus Semua Soal Paket</button>
        </div>
        <div class="preview-list">
          ${existingQuestions
            .map((q) => {
              const keyObj = Array.isArray(q.answer_keys) ? q.answer_keys[0] : q.answer_keys;
              const kunci = keyObj?.correct_option || '-';
              const exp = keyObj?.explanation || '-';
              return `
                <article class="preview-card">
                  <div class="row-between">
                    <span class="badge badge--teal">No. ${q.question_number} · ${escapeHtml(q.topic)}</span>
                    <span class="badge badge--green">Kunci: ${escapeHtml(kunci.toUpperCase())}</span>
                  </div>
                  <p class="preview-question">${escapeHtml(q.question_text)}</p>
                  <div class="preview-exp small-text muted"><strong>Pembahasan:</strong> ${escapeHtml(exp)}</div>
                </article>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderPkgModal(pkg) {
    const isEdit = Boolean(pkg);
    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pkg-modal-title">
        <div class="card modal-card">
          <div class="modal-head">
            <h2 id="pkg-modal-title">${isEdit ? 'Ubah Paket Tryout' : 'Buat Paket Tryout Baru'}</h2>
            <button type="button" class="btn-icon" id="close-pkg-modal" aria-label="Tutup">✕</button>
          </div>
          <form id="pkg-form" class="form-stack">
            <div class="field">
              <label for="pkg-title">Judul Paket</label>
              <input id="pkg-title" name="title" type="text" value="${escapeHtml(pkg?.title || '')}" placeholder="Contoh: SKB Paket 1" required />
            </div>
            <div class="field">
              <label for="pkg-jabatan">Jabatan / Formasi</label>
              <input id="pkg-jabatan" name="jabatan" type="text" value="${escapeHtml(pkg?.jabatan || '')}" placeholder="Contoh: Analis SDM Aparatur Ahli Pertama" required />
            </div>
            <div class="field">
              <label for="pkg-desc">Deskripsi Singkat (opsional)</label>
              <textarea id="pkg-desc" name="description" rows="2" placeholder="Kisi-kisi atau fokus materi paket ini">${escapeHtml(pkg?.description || '')}</textarea>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn btn--ghost" id="cancel-pkg-modal">Batal</button>
              <button type="submit" class="btn btn--primary">${isEdit ? 'Simpan Perubahan' : 'Buat Paket Draf'}</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  function bindEvents(pkg, validation) {
    container.querySelector('#new-pkg-btn')?.addEventListener('click', () => {
      editingPkg = null;
      showPkgModal = true;
      draw();
    });

    // Pilih paket
    container.querySelectorAll('[data-select-pkg]').forEach((el) => {
      el.addEventListener('click', async (e) => {
        if (e.target.closest('button')) return;
        const id = el.dataset.selectPkg;
        if (id === selectedPkgId) return;
        selectedPkgId = id;
        stagedQuestions = [];
        editingStagedIdx = null;
        await loadExistingQuestions(id);
        draw();
      });
    });

    // Terbitkan / Sembunyikan
    container.querySelectorAll('[data-toggle-publish]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = packages.find((p) => p.id === btn.dataset.togglePublish);
        if (!target) return;
        const nextState = !target.is_published;

        if (nextState && target.total_questions !== 100) {
          showToast('Paket hanya bisa diterbitkan jika memiliki tepat 100 soal.', 'error');
          return;
        }

        const { error } = await supabase
          .from('packages')
          .update({ is_published: nextState })
          .eq('id', target.id);

        if (error) {
          showToast(error.message, 'error');
          return;
        }

        showToast(nextState ? 'Paket berhasil diterbitkan!' : 'Paket disembunyikan ke draf.', 'success');
        await loadPackages();
        draw();
      });
    });

    // Edit paket
    container.querySelectorAll('[data-edit-pkg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingPkg = packages.find((p) => p.id === btn.dataset.editPkg) || null;
        showPkgModal = true;
        draw();
      });
    });

    // Hapus paket
    container.querySelectorAll('[data-delete-pkg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = packages.find((p) => p.id === btn.dataset.deletePkg);
        if (!target) return;
        const ok = window.confirm(
          `Hapus paket "${target.title}" beserta seluruh soal dan riwayat ujiannya? Tindakan ini tidak bisa dibatalkan.`
        );
        if (!ok) return;

        const { error } = await supabase.from('packages').delete().eq('id', target.id);
        if (error) {
          showToast(`Gagal menghapus paket: ${error.message}`, 'error');
          return;
        }
        showToast('Paket berhasil dihapus.', 'info');
        stagedQuestions = [];
        await loadPackages();
        draw();
      });
    });

    // Modal paket
    const closeModal = () => {
      showPkgModal = false;
      editingPkg = null;
      draw();
    };
    container.querySelector('#close-pkg-modal')?.addEventListener('click', closeModal);
    container.querySelector('#cancel-pkg-modal')?.addEventListener('click', closeModal);
    container.querySelector('#pkg-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const title = String(fd.get('title') || '').trim();
      const jabatan = String(fd.get('jabatan') || '').trim();
      const description = String(fd.get('description') || '').trim();

      if (!title || !jabatan) {
        showToast('Judul paket dan jabatan wajib diisi.', 'error');
        return;
      }

      if (editingPkg) {
        const { error } = await supabase
          .from('packages')
          .update({ title, jabatan, description })
          .eq('id', editingPkg.id);
        if (error) {
          showToast(`Gagal mengubah paket: ${error.message}`, 'error');
          return;
        }
        showToast('Paket berhasil diperbarui.', 'success');
      } else {
        const { data, error } = await supabase
          .from('packages')
          .insert({ title, jabatan, description, created_by: state.user.id })
          .select('id')
          .single();
        if (error) {
          showToast(`Gagal membuat paket: ${error.message}`, 'error');
          return;
        }
        selectedPkgId = data.id;
        showToast('Paket draf berhasil dibuat.', 'success');
      }

      showPkgModal = false;
      editingPkg = null;
      await loadPackages();
      draw();
    });

    // Tab Impor vs Tersimpan
    container.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        draw();
      });
    });

    // Template & Prompt
    container.querySelector('#dl-json-tpl')?.addEventListener('click', () => {
      downloadTextFile(
        'template-tryout-skb.json',
        JSON.stringify(TEMPLATE_JSON, null, 2),
        'application/json;charset=utf-8'
      );
      showToast('Template JSON diunduh.', 'success');
    });

    container.querySelector('#dl-csv-tpl')?.addEventListener('click', () => {
      downloadTextFile('template-tryout-skb.csv', TEMPLATE_CSV, 'text/csv;charset=utf-8');
      showToast('Template CSV diunduh.', 'success');
    });

    container.querySelector('#copy-prompt-btn')?.addEventListener('click', async () => {
      const promptText = buildQuestionGeneratorPrompt(pkg?.jabatan || 'Nama Jabatan SKB', 25);
      try {
        await navigator.clipboard.writeText(promptText);
        showToast('Prompt pembuat 25 soal berhasil disalin!', 'success');
      } catch {
        showToast('Gagal menyalin otomatis. Izin clipboard ditolak browser.', 'error');
      }
    });

    // Mode impor
    container.querySelectorAll('input[name="importMode"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        importMode = radio.value;
        draw();
      });
    });

    // Input textarea
    container.querySelector('#raw-json-input')?.addEventListener('input', (e) => {
      rawText = e.target.value;
    });

    // Unggah file .json / .csv
    container.querySelector('#file-import-input')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const text = await file.text();
      rawText = text;
      const isCsv = file.name.toLowerCase().endsWith('.csv');

      try {
        const result = isCsv ? parseCsvText(text) : parseJsonText(text);
        stagedQuestions = result.questions;
        editingStagedIdx = null;
        showToast(`Berhasil membaca ${stagedQuestions.length} soal dari ${file.name}.`, 'info');
        draw();
      } catch (err) {
        showToast(err.message, 'error', 5000);
      }
    });

    // Parse teks tempel
    container.querySelector('#parse-btn')?.addEventListener('click', () => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        showToast('Tempel JSON/CSV atau unggah file terlebih dahulu.', 'error');
        return;
      }

      try {
        const looksJson = trimmed.startsWith('{') || trimmed.startsWith('[');
        const result = looksJson ? parseJsonText(trimmed) : parseCsvText(trimmed);
        stagedQuestions = result.questions;
        editingStagedIdx = null;
        draw();
      } catch (err) {
        showToast(err.message, 'error', 5000);
      }
    });

    container.querySelector('#clear-staged-btn')?.addEventListener('click', () => {
      stagedQuestions = [];
      editingStagedIdx = null;
      rawText = '';
      draw();
    });

    // Edit & Hapus soal di pratinjau
    container.querySelectorAll('[data-open-staged-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingStagedIdx = Number(btn.dataset.openStagedEdit);
        draw();
      });
    });

    container.querySelector('[data-cancel-staged-edit]')?.addEventListener('click', () => {
      editingStagedIdx = null;
      draw();
    });

    container.querySelectorAll('[data-remove-staged]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.removeStaged);
        stagedQuestions.splice(idx, 1);
        editingStagedIdx = null;
        draw();
      });
    });

    container.querySelector('[data-edit-staged-form]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const idx = Number(e.currentTarget.dataset.editStagedForm);
      const fd = new FormData(e.currentTarget);
      stagedQuestions[idx] = {
        ...stagedQuestions[idx],
        topik: String(fd.get('topik') || '').trim(),
        pertanyaan: String(fd.get('pertanyaan') || '').trim(),
        opsi: {
          a: String(fd.get('opsi_a') || '').trim(),
          b: String(fd.get('opsi_b') || '').trim(),
          c: String(fd.get('opsi_c') || '').trim(),
          d: String(fd.get('opsi_d') || '').trim(),
          e: String(fd.get('opsi_e') || '').trim(),
        },
        kunci: String(fd.get('kunci') || '').trim().toLowerCase(),
        pembahasan: String(fd.get('pembahasan') || '').trim(),
      };
      editingStagedIdx = null;
      showToast(`Soal #${idx + 1} diperbarui di pratinjau.`, 'success');
      draw();
    });

    // Simpan ke Supabase lewat RPC admin_import_questions
    container.querySelector('#save-staged-btn')?.addEventListener('click', async () => {
      if (!pkg || !validation?.isValid || savingImport) return;
      savingImport = true;
      draw();

      const payload = stagedQuestions.map((q) => ({
        topik: q.topik,
        pertanyaan: q.pertanyaan,
        opsi: q.opsi,
        kunci: q.kunci,
        pembahasan: q.pembahasan,
      }));

      const { data, error } = await supabase.rpc('admin_import_questions', {
        p_package_id: pkg.id,
        p_questions: payload,
        p_replace: importMode === 'replace',
      });

      savingImport = false;
      if (error) {
        showToast(`Gagal menyimpan soal: ${error.message}`, 'error', 5000);
        draw();
        return;
      }

      showToast(
        `Berhasil menyimpan ${data.imported_count} soal! Total sekarang: ${data.total_questions}/100.`,
        'success',
        4000
      );
      stagedQuestions = [];
      rawText = '';
      editingStagedIdx = null;
      await loadPackages();
      draw();
    });

    // Hapus semua soal di paket terpilih
    container.querySelector('#delete-all-q-btn')?.addEventListener('click', async () => {
      if (!pkg) return;
      const ok = window.confirm(`Hapus semua ${existingQuestions.length} soal di paket "${pkg.title}"?`);
      if (!ok) return;

      const { error } = await supabase.from('questions').delete().eq('package_id', pkg.id);
      if (error) {
        showToast(`Gagal menghapus soal: ${error.message}`, 'error');
        return;
      }
      showToast('Semua soal di paket ini telah dihapus.', 'info');
      await loadPackages();
      draw();
    });
  }

  await loadPackages();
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