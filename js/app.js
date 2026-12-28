import {
  CHORDS,
  CHORD_ORDER,
  fingerCountToChord,
  addCustomChord,
  removeCustomChord,
} from './chord-mapping.js';
import { AudioEngine } from './audio-engine.js';
import { TiltDynamics } from './tilt-dynamics.js';
import { CameraController } from './camera.js';
import { HandTracker } from './hand-tracking.js';
import { SettingsManager } from './settings.js';

const audio = new AudioEngine();
const settings = new SettingsManager();

const videoEl = document.getElementById('cameraVideo');
const canvasEl = document.getElementById('landmarkCanvas');
const cameraPlaceholder = document.getElementById('cameraPlaceholder');
const cameraStatusBadge = document.getElementById('cameraStatusBadge');
const toggleCameraBtn = document.getElementById('toggleCameraBtn');
const muteBtn = document.getElementById('muteBtn');

const tiltDynamicsText = document.getElementById('tiltDynamicsText');
const tiltMeterFill = document.getElementById('tiltMeterFill');
const dynamicsBadge = document.getElementById('dynamicsBadge');

const currentChordName = document.getElementById('currentChordName');
const currentChordNotes = document.getElementById('currentChordNotes');
const fingerCountEl = document.getElementById('fingerCount');
const chordGrid = document.getElementById('chordGrid');

const customChordForm = document.getElementById('customChordForm');
const customChordNameInput = document.getElementById('customChordName');
const customChordNotesInput = document.getElementById('customChordNotes');

const volumeSlider = document.getElementById('volumeSlider');
const volumeValue = document.getElementById('volumeValue');
const tiltSensitivitySlider = document.getElementById('tiltSensitivitySlider');
const tiltSensitivityValue = document.getElementById('tiltSensitivityValue');
const sensitivitySlider = document.getElementById('sensitivitySlider');
const sensitivityValue = document.getElementById('sensitivityValue');

const recordBtn = document.getElementById('recordBtn');
const recordStatusBadge = document.getElementById('recordStatusBadge');
const recordingList = document.getElementById('recordingList');

const tiltDynamics = new TiltDynamics((intensity) => {
  audio.setDynamics(intensity);
  const pct = Math.round(intensity * 100);
  const label = tiltDynamics.getLabel();
  tiltDynamicsText.textContent = `${label} · ${pct}%`;
  tiltMeterFill.style.width = `${pct}%`;
  dynamicsBadge.textContent = `강약 ${pct}%`;
});

const camera = new CameraController(videoEl);
let cameraActive = false;

let pendingChord = null;
let pendingFrames = 0;
let lastDetectedTime = 0;

let isRecording = false;
let recordStartTime = 0;
let currentEvents = [];
let recordings = [];

function updateChordUI(chordName, fingerCount = null) {
  if (chordName && CHORDS[chordName]) {
    currentChordName.textContent = CHORDS[chordName].name;
    currentChordNotes.textContent = CHORDS[chordName].notesText;
  } else {
    currentChordName.textContent = '-';
    currentChordNotes.textContent = '인식 대기';
  }
  if (fingerCount !== null) {
    fingerCountEl.textContent = `${fingerCount}개`;
  }
  document.querySelectorAll('.chord-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.chord === chordName);
  });
}

function recordEvent(chordName) {
  if (!isRecording) return;
  currentEvents.push({
    time: performance.now() - recordStartTime,
    chord: chordName,
    dynamics: audio.dynamics,
  });
}

function applyChord(chordName, fingerCount = null) {
  if (chordName) {
    if (audio.currentChord !== chordName) {
      audio.playChord(chordName);
      recordEvent(chordName);
    }
    updateChordUI(chordName, fingerCount);
  } else {
    if (audio.currentChord !== null) {
      audio.stopChord();
      recordEvent(null);
    }
    updateChordUI(null, fingerCount);
  }
}

function renderChordGrid() {
  chordGrid.innerHTML = '';
  CHORD_ORDER.forEach((key) => {
    const info = CHORDS[key];
    const btn = document.createElement('button');
    btn.className = 'chord-card';
    btn.dataset.chord = key;
    if (audio.currentChord === key) {
      btn.classList.add('active');
    }
    const fingerLabel = info.fingers !== null ? ` (${info.fingers}개)` : info.custom ? ' (직접추가)' : '';
    btn.innerHTML = `<div class="label">${info.name}</div><div class="sub">${info.notesText}${fingerLabel}</div>`;

    if (info.custom) {
      const delBtn = document.createElement('span');
      delBtn.className = 'chord-del-btn';
      delBtn.textContent = '×';
      delBtn.title = '코드 삭제';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (audio.currentChord === key) {
          applyChord(null, 0);
        }
        removeCustomChord(key);
        renderChordGrid();
      });
      btn.appendChild(delBtn);
    }

    btn.addEventListener('click', async () => {
      await tiltDynamics.enableDeviceMotion();
      audio.unlockAndPing();
      if (audio.ctx && audio.ctx.state === 'suspended') {
        await audio.ctx.resume();
      }
      if (audio.currentChord === key) {
        applyChord(null, 0);
      } else {
        applyChord(key, info.fingers ?? 0);
      }
    });
    chordGrid.appendChild(btn);
  });
}

customChordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  await tiltDynamics.enableDeviceMotion();
  audio.unlockAndPing();
  const result = addCustomChord(customChordNameInput.value, customChordNotesInput.value);
  if (!result.ok) {
    customChordNameInput.focus();
    return;
  }
  renderChordGrid();
  applyChord(result.chordName, 0);
  customChordNameInput.value = '';
  customChordNotesInput.value = '';
});

document.querySelectorAll('.preset-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const [pName, pNotes] = (chip.dataset.preset || '').split('|');
    if (pName) customChordNameInput.value = pName;
    if (pNotes) customChordNotesInput.value = pNotes;
  });
});

const tracker = new HandTracker(videoEl, canvasEl, ({ detected, fingerCount, landmarks }) => {
  const now = performance.now();
  if (!detected) {
    tiltDynamics.releaseHand();
    if (now - lastDetectedTime > settings.graceMs) {
      pendingChord = null;
      pendingFrames = 0;
      applyChord(null, 0);
    }
    return;
  }

  lastDetectedTime = now;
  tiltDynamics.updateFromHandLandmarks(landmarks);

  const targetChord = fingerCountToChord(fingerCount);
  fingerCountEl.textContent = `${fingerCount}개`;

  if (targetChord === pendingChord) {
    pendingFrames += 1;
    if (pendingFrames >= settings.sensitivityFrames) {
      applyChord(targetChord, fingerCount);
    }
  } else {
    pendingChord = targetChord;
    pendingFrames = 1;
  }
});

renderChordGrid();

toggleCameraBtn.addEventListener('click', async () => {
  await tiltDynamics.enableDeviceMotion();
  audio.unlockAndPing();
  if (!cameraActive) {
    toggleCameraBtn.disabled = true;
    toggleCameraBtn.textContent = '카메라 연결 중...';
    try {
      await camera.start();
      cameraPlaceholder.style.display = 'none';
      cameraStatusBadge.textContent = '인식 중';
      cameraStatusBadge.classList.add('active');
      toggleCameraBtn.textContent = '카메라 정지';
      toggleCameraBtn.classList.replace('btn-primary', 'btn-secondary');
      cameraActive = true;
      await tracker.init();
      tracker.start();
    } catch (err) {
      cameraPlaceholder.textContent = '카메라 권한이 거부되었거나 사용할 수 없습니다. 아래 코드 버튼을 터치해 연주할 수 있습니다.';
      cameraStatusBadge.textContent = '권한 필요';
      toggleCameraBtn.textContent = '카메라 시작';
    } finally {
      toggleCameraBtn.disabled = false;
    }
  } else {
    tracker.stop();
    camera.stop();
    tiltDynamics.releaseHand();
    cameraPlaceholder.style.display = 'block';
    cameraPlaceholder.textContent = '카메라를 시작하면 손 모양이 표시됩니다.';
    cameraStatusBadge.textContent = '연결 대기';
    cameraStatusBadge.classList.remove('active');
    toggleCameraBtn.textContent = '카메라 시작';
    toggleCameraBtn.classList.replace('btn-secondary', 'btn-primary');
    cameraActive = false;
    applyChord(null, 0);
  }
});

muteBtn.addEventListener('click', async () => {
  await tiltDynamics.enableDeviceMotion();
  audio.ensureContext();
  const nextMuted = !audio.muted;
  audio.setMuted(nextMuted);
  muteBtn.textContent = nextMuted ? '소리 켜기' : '음소거';
});

function switchTab(tabId) {
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabId}`));
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
}
document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.querySelectorAll('[data-instrument]').forEach((card) => {
  card.addEventListener('click', async () => {
    await tiltDynamics.enableDeviceMotion();
    const inst = card.dataset.instrument;
    settings.instrument = inst;
    audio.setInstrument(inst);
    document.querySelectorAll('[data-instrument]').forEach((c) => c.classList.toggle('active', c === card));
  });
});

volumeSlider.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  settings.volume = val;
  volumeValue.textContent = `${val}%`;
  audio.setVolume(val / 100);
});

tiltSensitivitySlider.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  settings.tiltSensitivity = val;
  tiltDynamics.setSensitivity(val);
  tiltSensitivityValue.textContent = val >= 8 ? '매우 민감' : val <= 3 ? '차분함' : '보통';
});

sensitivitySlider.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  settings.sensitivityFrames = val;
  sensitivityValue.textContent = `${val} 프레임`;
});

function renderRecordings() {
  if (recordings.length === 0) {
    recordingList.innerHTML = '<div class="empty-state">아직 저장된 연주가 없습니다.</div>';
    return;
  }
  recordingList.innerHTML = '';
  recordings.forEach((rec, idx) => {
    const item = document.createElement('div');
    item.className = 'recording-item';
    item.innerHTML = `
      <div class="recording-info">
        <h4>${rec.title}</h4>
        <p>${rec.events.length}개 이벤트 · ${(rec.duration / 1000).toFixed(1)}초</p>
      </div>
      <div class="recording-actions">
        <button class="btn btn-primary" data-play="${idx}">재생</button>
        <button class="btn btn-danger" data-del="${idx}">삭제</button>
      </div>
    `;
    recordingList.appendChild(item);
  });

  recordingList.querySelectorAll('[data-play]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rec = recordings[Number(btn.dataset.play)];
      audio.ensureContext();
      rec.events.forEach((ev) => {
        setTimeout(() => {
          if (typeof ev.dynamics === 'number') {
            audio.setDynamics(ev.dynamics);
          }
          const info = ev.chord && CHORDS[ev.chord];
          const fCount = info && info.fingers !== null ? info.fingers : 0;
          applyChord(ev.chord, fCount);
        }, ev.time);
      });
      setTimeout(() => applyChord(null, 0), rec.duration + 120);
    });
  });

  recordingList.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      recordings.splice(Number(btn.dataset.del), 1);
      renderRecordings();
    });
  });
}

recordBtn.addEventListener('click', () => {
  if (!isRecording) {
    isRecording = true;
    recordStartTime = performance.now();
    currentEvents = [];
    recordBtn.textContent = '녹음 정지 및 저장';
    recordBtn.classList.replace('btn-primary', 'btn-danger');
    recordStatusBadge.textContent = '녹음 중';
    recordStatusBadge.classList.add('recording');
  } else {
    isRecording = false;
    const duration = performance.now() - recordStartTime;
    recordings.unshift({
      title: `연주 기록 #${recordings.length + 1}`,
      duration,
      events: currentEvents,
    });
    recordBtn.textContent = '새 녹음 시작';
    recordBtn.classList.replace('btn-danger', 'btn-primary');
    recordStatusBadge.textContent = '대기 중';
    recordStatusBadge.classList.remove('recording');
    renderRecordings();
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}