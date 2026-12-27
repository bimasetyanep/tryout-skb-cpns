const VALID_KEYS = ['a', 'b', 'c', 'd', 'e'];

export const TEMPLATE_JSON = {
  judul: 'SKB Paket 1',
  jabatan: 'Analis SDM Aparatur Ahli Pertama',
  soal: [
    {
      topik: 'Manajemen ASN',
      pertanyaan:
        'Undang-Undang yang menjadi dasar hukum terbaru mengenai Aparatur Sipil Negara (ASN) di Indonesia adalah...',
      opsi: {
        a: 'UU Nomor 5 Tahun 2014',
        b: 'UU Nomor 20 Tahun 2023',
        c: 'UU Nomor 23 Tahun 2014',
        d: 'UU Nomor 30 Tahun 2014',
        e: 'UU Nomor 11 Tahun 2020',
      },
      kunci: 'b',
      pembahasan:
        'UU Nomor 20 Tahun 2023 tentang Aparatur Sipil Negara mencabut dan menggantikan UU Nomor 5 Tahun 2014 sebagai dasar hukum manajemen ASN terbaru.',
    },
    {
      topik: 'Sistem Merit',
      pertanyaan:
        'Kebijakan dan manajemen ASN yang berdasarkan pada kualifikasi, kompetensi, dan kinerja secara adil dan wajar disebut...',
      opsi: {
        a: 'Sistem Karier Tertutup',
        b: 'Sistem Merit',
        c: 'Sistem Patronase',
        d: 'Sistem Desentralisasi',
        e: 'Sistem Pangkat Reguler',
      },
      kunci: 'b',
      pembahasan:
        'Sistem Merit adalah kebijakan dan manajemen ASN yang didasarkan pada kualifikasi, kompetensi, dan kinerja secara adil dan wajar tanpa diskriminasi.',
    },
  ],
};

export const TEMPLATE_CSV = [
  'topik,pertanyaan,a,b,c,d,e,kunci,pembahasan',
  '"Manajemen ASN","Undang-Undang terbaru tentang Aparatur Sipil Negara di Indonesia adalah...","UU Nomor 5 Tahun 2014","UU Nomor 20 Tahun 2023","UU Nomor 23 Tahun 2014","UU Nomor 30 Tahun 2014","UU Nomor 11 Tahun 2020","b","UU Nomor 20 Tahun 2023 menggantikan UU Nomor 5 Tahun 2014 tentang ASN."',
  '"Sistem Merit","Kebijakan manajemen ASN berbasis kualifikasi, kompetensi, dan kinerja secara adil disebut...","Sistem Karier Tertutup","Sistem Merit","Sistem Patronase","Sistem Desentralisasi","Sistem Pangkat Reguler","b","Sistem Merit mengutamakan kualifikasi, kompetensi, dan kinerja tanpa diskriminasi."',
].join('\n');

export function buildQuestionGeneratorPrompt(jabatan = 'Nama Jabatan SKB', jumlah = 25) {
  return `Buatkan ${jumlah} soal latihan SKB CPNS berbahasa Indonesia untuk formasi/jabatan: "${jabatan}".

Syarat soal:
- Tingkat kesulitan setara CAT BKN terbaru (HOTS, studi kasus, dan regulasi terkini).
- Setiap soal WAJIB memiliki 5 opsi jawaban (a, b, c, d, e) yang lengkap dan setara panjangnya.
- Kunci jawaban hanya 1 huruf kecil (a/b/c/d/e), terdistribusi merata.
- Pembahasan jelas, ringkas, dan mencantumkan dasar aturan/konsepnya.
- Tidak boleh ada soal yang mirip atau ganda.

Keluarkan HANYA format JSON valid (tanpa teks pembuka/penutup) sesuai struktur berikut:
{
  "judul": "SKB Paket 1",
  "jabatan": "${jabatan}",
  "soal": [
    {
      "topik": "Nama Topik/Submateri",
      "pertanyaan": "Teks pertanyaan lengkap...",
      "opsi": {
        "a": "Pilihan A",
        "b": "Pilihan B",
        "c": "Pilihan C",
        "d": "Pilihan D",
        "e": "Pilihan E"
      },
      "kunci": "a",
      "pembahasan": "Penjelasan jawaban benar secara ringkas dan akurat."
    }
  ]
}`;
}

export function normalizeText(str) {
  return String(str ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Parser CSV standar RFC-4180 (mendukung tanda kutip, koma di dalam sel, dan baris baru).
 */
export function parseCsvText(csvText) {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  const nonEmptyRows = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (nonEmptyRows.length < 2) {
    throw new Error('File CSV harus memiliki baris header dan minimal 1 baris soal.');
  }

  const headers = nonEmptyRows[0].map((h) => normalizeText(h));
  const requiredHeaders = ['topik', 'pertanyaan', 'a', 'b', 'c', 'd', 'e', 'kunci', 'pembahasan'];
  const missing = requiredHeaders.filter((h) => !headers.includes(h));

  if (missing.length > 0) {
    throw new Error(`Header CSV tidak lengkap. Kolom yang hilang: ${missing.join(', ')}`);
  }

  const idx = Object.fromEntries(headers.map((h, i) => [h, i]));

  const questions = nonEmptyRows.slice(1).map((cols, i) => ({
    _row: i + 2, // Baris 1 adalah header
    topik: String(cols[idx.topik] ?? '').trim(),
    pertanyaan: String(cols[idx.pertanyaan] ?? '').trim(),
    opsi: {
      a: String(cols[idx.a] ?? '').trim(),
      b: String(cols[idx.b] ?? '').trim(),
      c: String(cols[idx.c] ?? '').trim(),
      d: String(cols[idx.d] ?? '').trim(),
      e: String(cols[idx.e] ?? '').trim(),
    },
    kunci: String(cols[idx.kunci] ?? '').trim().toLowerCase(),
    pembahasan: String(cols[idx.pembahasan] ?? '').trim(),
  }));

  return {
    meta: { judul: '', jabatan: '' },
    questions,
  };
}

/**
 * Parser JSON (menerima format { judul, jabatan, soal: [...] } atau langsung array soal [...]).
 */
export function parseJsonText(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText.replace(/^\uFEFF/, '').trim());
  } catch (err) {
    throw new Error(`Format JSON tidak valid: ${err.message}`);
  }

  const list = Array.isArray(parsed) ? parsed : parsed?.soal;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('JSON harus memiliki array "soal" yang berisi minimal 1 soal.');
  }

  const questions = list.map((item, i) => {
    const opsiRaw = item?.opsi && typeof item.opsi === 'object' ? item.opsi : {};
    return {
      _row: i + 1,
      topik: String(item?.topik ?? '').trim(),
      pertanyaan: String(item?.pertanyaan ?? '').trim(),
      opsi: {
        a: String(opsiRaw.a ?? opsiRaw.A ?? item?.a ?? '').trim(),
        b: String(opsiRaw.b ?? opsiRaw.B ?? item?.b ?? '').trim(),
        c: String(opsiRaw.c ?? opsiRaw.C ?? item?.c ?? '').trim(),
        d: String(opsiRaw.d ?? opsiRaw.D ?? item?.d ?? '').trim(),
        e: String(opsiRaw.e ?? opsiRaw.E ?? item?.e ?? '').trim(),
      },
      kunci: String(item?.kunci ?? '').trim().toLowerCase(),
      pembahasan: String(item?.pembahasan ?? '').trim(),
    };
  });

  return {
    meta: {
      judul: typeof parsed?.judul === 'string' ? parsed.judul.trim() : '',
      jabatan: typeof parsed?.jabatan === 'string' ? parsed.jabatan.trim() : '',
    },
    questions,
  };
}

/**
 * Validasi seluruh soal sebelum disimpan ke database.
 * Mengecek: topik, pertanyaan, 5 opsi lengkap, kunci a-e, pembahasan, duplikat internal & existing, batas 100 soal.
 */
export function validateQuestions(questions, existingQuestionTexts = [], replaceMode = false) {
  const existingSet = new Set(replaceMode ? [] : existingQuestionTexts.map(normalizeText));
  const seenInBatch = new Map();
  const errors = [];

  const existingCount = replaceMode ? 0 : existingQuestionTexts.length;
  const maxAllowed = 100 - existingCount;

  questions.forEach((q, idx) => {
    const rowLabel = q._row ? `Baris/Soal #${q._row}` : `Soal #${idx + 1}`;
    const reasons = [];

    if (!q.topik || !q.topik.trim()) {
      reasons.push('Topik kosong');
    }

    if (!q.pertanyaan || !q.pertanyaan.trim()) {
      reasons.push('Teks pertanyaan kosong');
    }

    const missingOpts = VALID_KEYS.filter((k) => !q.opsi?.[k] || !q.opsi[k].trim());
    if (missingOpts.length > 0) {
      reasons.push(`Opsi belum lengkap (${missingOpts.map((k) => k.toUpperCase()).join(', ')})`);
    }

    const key = String(q.kunci || '').trim().toLowerCase();
    if (!VALID_KEYS.includes(key)) {
      reasons.push('Kunci jawaban harus salah satu huruf a, b, c, d, atau e');
    }

    if (!q.pembahasan || !q.pembahasan.trim()) {
      reasons.push('Pembahasan belum diisi');
    }

    const normQ = normalizeText(q.pertanyaan);
    if (normQ) {
      if (existingSet.has(normQ)) {
        reasons.push('Soal ganda (sudah ada di paket ini)');
      } else if (seenInBatch.has(normQ)) {
        reasons.push(`Soal ganda dengan baris/soal #${seenInBatch.get(normQ)}`);
      } else {
        seenInBatch.set(normQ, q._row || idx + 1);
      }
    }

    if (reasons.length > 0) {
      errors.push({
        index: idx,
        rowLabel,
        reasons,
      });
    }
  });

  let quotaError = '';
  if (questions.length > maxAllowed) {
    quotaError = replaceMode
      ? `Jumlah soal (${questions.length}) melebihi batas maksimal 100 soal.`
      : `Paket sudah memiliki ${existingCount} soal (sisa kuota ${maxAllowed} soal), sedangkan Anda mencoba menambah ${questions.length} soal.`;
  }

  return {
    isValid: errors.length === 0 && !quotaError && questions.length > 0,
    errors,
    quotaError,
    totalCount: questions.length,
    existingCount,
    projectedTotal: existingCount + questions.length,
  };
}

export function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}