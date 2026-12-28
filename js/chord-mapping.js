const STORAGE_KEY = 'air_chord_custom_chords_v1';

const NOTE_FREQ_MAP = {
  '도': 261.63,
  '도#': 277.18,
  '레b': 277.18,
  '레': 293.66,
  '레#': 311.13,
  '미b': 311.13,
  '미': 329.63,
  '파': 349.23,
  '파#': 369.99,
  '솔b': 369.99,
  '솔': 392.00,
  '솔#': 415.30,
  '라b': 415.30,
  '라': 440.00,
  '라#': 466.16,
  '시b': 466.16,
  '시': 493.88,
};

export const DEFAULT_CHORDS = {
  C: { name: 'C', notesText: '도 · 미 · 솔', freqs: [261.63, 329.63, 392.00], fingers: 1, custom: false },
  G: { name: 'G', notesText: '솔 · 시 · 레', freqs: [196.00, 246.94, 293.66], fingers: 2, custom: false },
  Am: { name: 'Am', notesText: '라 · 도 · 미', freqs: [220.00, 261.63, 329.63], fingers: 3, custom: false },
  F: { name: 'F', notesText: '파 · 라 · 도', freqs: [174.61, 220.00, 261.63], fingers: 4, custom: false },
  Dm: { name: 'Dm', notesText: '레 · 파 · 라', freqs: [293.66, 349.23, 440.00], fingers: 0, custom: false },
  Em: { name: 'Em', notesText: '미 · 솔 · 시', freqs: [329.63, 392.00, 493.88], fingers: 5, custom: false },
  A7: { name: 'A7', notesText: '라 · 도# · 미 · 솔', freqs: [220.00, 277.18, 329.63, 392.00], fingers: null, custom: false },
  D: { name: 'D', notesText: '레 · 파# · 라', freqs: [293.66, 369.99, 440.00], fingers: null, custom: false },
};

export const CHORDS = { ...DEFAULT_CHORDS };
export const CHORD_ORDER = Object.keys(CHORDS);

export function parseNotesOrFreqs(inputText) {
  const cleaned = String(inputText || '').trim();
  if (!cleaned) {
    return { notesText: '도 · 미 · 솔', freqs: [261.63, 329.63, 392.00] };
  }

  const tokens = cleaned
    .split(/[,·/|\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const numericFreqs = tokens
    .map((t) => Number(t))
    .filter((n) => !Number.isNaN(n) && n >= 40 && n <= 4000);

  if (numericFreqs.length > 0) {
    return {
      notesText: numericFreqs.map((f) => `${f}Hz`).join(' · '),
      freqs: numericFreqs,
    };
  }

  const matchedFreqs = [];
  const matchedLabels = [];
  for (const tok of tokens) {
    if (NOTE_FREQ_MAP[tok]) {
      matchedFreqs.push(NOTE_FREQ_MAP[tok]);
      matchedLabels.push(tok);
    }
  }

  if (matchedFreqs.length > 0) {
    return {
      notesText: matchedLabels.join(' · '),
      freqs: matchedFreqs,
    };
  }

  return {
    notesText: tokens.join(' · '),
    freqs: [261.63, 329.63, 392.00],
  };
}

function rebuildOrder() {
  CHORD_ORDER.length = 0;
  Object.keys(CHORDS).forEach((k) => CHORD_ORDER.push(k));
}

export function saveCustomChords() {
  try {
    const customOnly = {};
    Object.entries(CHORDS).forEach(([key, val]) => {
      if (val.custom) {
        customOnly[key] = {
          name: val.name,
          notesText: val.notesText,
          freqs: val.freqs,
          fingers: null,
          custom: true,
        };
      }
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(customOnly));
  } catch (e) {
    // Ignore storage errors
  }
}

export function loadCustomChords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    Object.entries(parsed).forEach(([key, val]) => {
      if (val && val.name && Array.isArray(val.freqs) && val.freqs.length > 0) {
        CHORDS[key] = {
          name: String(val.name).slice(0, 12),
          notesText: String(val.notesText || '사용자 코드'),
          freqs: val.freqs.map(Number).filter((n) => !Number.isNaN(n) && n > 0),
          fingers: null,
          custom: true,
        };
      }
    });
    rebuildOrder();
  } catch (e) {
    // Ignore parse errors
  }
}

export function addCustomChord(name, notesOrFreqInput) {
  const cleanName = String(name || '').trim().slice(0, 12);
  if (!cleanName) return { ok: false, message: '코드 이름을 입력해 주세요.' };
  const parsed = parseNotesOrFreqs(notesOrFreqInput);
  CHORDS[cleanName] = {
    name: cleanName,
    notesText: parsed.notesText,
    freqs: parsed.freqs,
    fingers: null,
    custom: true,
  };
  rebuildOrder();
  saveCustomChords();
  return { ok: true, chordName: cleanName };
}

export function removeCustomChord(name) {
  if (!CHORDS[name] || !CHORDS[name].custom) return false;
  delete CHORDS[name];
  rebuildOrder();
  saveCustomChords();
  return true;
}

export function fingerCountToChord(count) {
  switch (count) {
    case 0: return 'Dm';
    case 1: return 'C';
    case 2: return 'G';
    case 3: return 'Am';
    case 4: return 'F';
    case 5: return 'Em';
    default: return null;
  }
}

loadCustomChords();