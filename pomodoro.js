/* ==========================================================================
   DailyZone — Lightweight Wine Noir Pomodoro Timer
   No particles, timestamp-based, 1Hz text + rAF dial while visible,
   BroadcastChannel state-change + 4s heartbeat sync
   ========================================================================== */
(function () {
  'use strict';

  const PRESETS_KEY = 'dailyzone_pomo_presets';
  const DATA_KEY = 'dailyzone_data_v1';
  const SOUNDS_KEY = 'dailyzone_sounds';
  const CIRCUMFERENCE = 2 * Math.PI * 88; // 552.92

  const isEmbedded = new URLSearchParams(location.search).get('embedded') === '1';
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('dailyzone') : null;

  function loadPresets() {
    try {
      const p = JSON.parse(localStorage.getItem(PRESETS_KEY) || '{}');
      return {
        focus: Math.max(1, Math.min(120, Number(p.focus) || 25)),
        short: Math.max(1, Math.min(45, Number(p.short) || 5)),
        long: Math.max(1, Math.min(60, Number(p.long) || 15))
      };
    } catch (e) {
      return { focus: 25, short: 5, long: 15 };
    }
  }

  let presets = loadPresets();
  let mode = 'focus';
  let totalMs = presets.focus * 60 * 1000;
  let remainingMs = totalMs;
  let endTimestamp = null;
  let running = false;
  let completedCycleCount = 0;
  let soundsEnabled = localStorage.getItem(SOUNDS_KEY) !== 'false';
  let rafId = null;
  let secTimerId = null;
  let heartbeatId = null;
  let lastTextShown = '';

  const dom = {
    returnBtn: document.getElementById('pomoReturnBtn'),
    modeTabs: document.querySelectorAll('.pomo-tab'),
    progressCircle: document.getElementById('pomoProgressCircle'),
    handGroup: document.getElementById('pomoHandGroup'),
    modeLabel: document.getElementById('pomoModeLabel'),
    timeText: document.getElementById('pomoTimeText'),
    subText: document.getElementById('pomoSubText'),
    dots: document.querySelectorAll('.session-dot'),
    linkedTaskSelect: document.getElementById('linkedTaskSelect'),
    startBtn: document.getElementById('pomoStartBtn'),
    resetBtn: document.getElementById('pomoResetBtn'),
    presetFocus: document.getElementById('presetFocusInput'),
    presetShort: document.getElementById('presetShortInput'),
    presetLong: document.getElementById('presetLongInput')
  };

  dom.presetFocus.value = presets.focus;
  dom.presetShort.value = presets.short;
  dom.presetLong.value = presets.long;

  function postToMain(msg) {
    if (channel) {
      try { channel.postMessage(msg); } catch (e) {}
    }
    if (isEmbedded && window.parent && window.parent !== window) {
      window.parent.postMessage(msg, '*');
    }
  }

  function emitState() {
    postToMain({
      type: 'POMO_STATE',
      running,
      mode,
      modeLabel: mode === 'focus' ? 'Focus' : (mode === 'short' ? 'Break' : 'Long Break'),
      formatted: formatMs(remainingMs)
    });
  }

  function playChime() {
    if (!soundsEnabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.14;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.11, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.7);
      });
    } catch (e) {}
  }

  function formatMs(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function updateTaskOptions(tasks) {
    const prev = dom.linkedTaskSelect.value;
    dom.linkedTaskSelect.innerHTML = '<option value="">No specific task linked</option>';
    tasks.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.title;
      dom.linkedTaskSelect.appendChild(opt);
    });
    if (prev && Array.from(dom.linkedTaskSelect.options).some((o) => o.value === prev)) {
      dom.linkedTaskSelect.value = prev;
    }
  }

  function populateTasksFromStorage() {
    try {
      const raw = JSON.parse(localStorage.getItem(DATA_KEY) || '{}');
      if (Array.isArray(raw.tasks)) {
        updateTaskOptions(raw.tasks.filter((t) => !t.completed).map((t) => ({ id: t.id, title: t.title })));
      }
    } catch (e) {}
  }

  function updateDialOnly() {
    const ratio = totalMs > 0 ? Math.max(0, Math.min(1, (totalMs - remainingMs) / totalMs)) : 0;
    dom.progressCircle.style.strokeDashoffset = (CIRCUMFERENCE * ratio).toFixed(2);
    dom.handGroup.style.transform = `rotate(${(ratio * 360).toFixed(1)}deg)`;
  }

  function updateTextUI() {
    const formatted = formatMs(remainingMs);
    if (formatted !== lastTextShown) {
      lastTextShown = formatted;
      dom.timeText.textContent = formatted;
      document.title = running ? `${formatted} · DailyZone Focus` : 'DailyZone · Focus Timer';
    }
    dom.startBtn.textContent = running ? 'Pause' : (remainingMs < totalMs ? 'Resume' : 'Start');
    const filledCount = completedCycleCount % 4 || (completedCycleCount > 0 && completedCycleCount % 4 === 0 ? 4 : 0);
    dom.dots.forEach((dot, idx) => dot.classList.toggle('is-filled', idx < filledCount));
    const labelMap = { focus: 'DEEP FOCUS', short: 'SHORT BREAK', long: 'LONG BREAK' };
    dom.modeLabel.textContent = labelMap[mode];
    updateDialOnly();
  }

  function stopTimers() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (secTimerId) { clearInterval(secTimerId); secTimerId = null; }
    if (heartbeatId) { clearInterval(heartbeatId); heartbeatId = null; }
  }

  function setMode(nextMode) {
    stopTimers();
    running = false;
    endTimestamp = null;
    mode = nextMode;
    document.body.className = `mode-${nextMode}`;
    dom.modeTabs.forEach((b) => {
      const active = b.dataset.mode === nextMode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    totalMs = presets[nextMode] * 60 * 1000;
    remainingMs = totalMs;
    dom.subText.textContent = 'Ready';
    lastTextShown = '';
    updateTextUI();
    emitState();
  }

  function finishSession() {
    stopTimers();
    running = false;
    endTimestamp = null;
    remainingMs = 0;
    playChime();

    if (mode === 'focus') {
      completedCycleCount += 1;
      postToMain({
        type: 'POMO_SESSION_COMPLETE',
        linkedTaskId: dom.linkedTaskSelect.value || null
      });
      dom.subText.textContent = 'Focus block complete!';
      updateTextUI();
      emitState();
      setTimeout(() => setMode(completedCycleCount % 4 === 0 ? 'long' : 'short'), 900);
    } else {
      dom.subText.textContent = 'Break complete';
      updateTextUI();
      emitState();
      setTimeout(() => setMode('focus'), 900);
    }
  }

  function startLoops() {
    stopTimers();

    // Update display text at most once per second (computed from timestamp)
    secTimerId = setInterval(() => {
      if (!running || !endTimestamp) return;
      remainingMs = Math.max(0, endTimestamp - Date.now());
      const formatted = formatMs(remainingMs);
      if (formatted !== lastTextShown) {
        lastTextShown = formatted;
        dom.timeText.textContent = formatted;
        document.title = `${formatted} · DailyZone Focus`;
      }
      if (remainingMs <= 0) finishSession();
    }, 500);

    // Broadcast heartbeat every 4 seconds while running
    heartbeatId = setInterval(() => {
      if (running) emitState();
    }, 4000);

    // Smooth dial via rAF ONLY while page is visible
    const dialStep = () => {
      if (!running || !endTimestamp || document.hidden) {
        rafId = null;
        return;
      }
      remainingMs = Math.max(0, endTimestamp - Date.now());
      if (remainingMs <= 0) {
        finishSession();
        return;
      }
      updateDialOnly();
      rafId = requestAnimationFrame(dialStep);
    };
    if (!document.hidden) rafId = requestAnimationFrame(dialStep);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && running && endTimestamp) {
      remainingMs = Math.max(0, endTimestamp - Date.now());
      if (remainingMs <= 0) finishSession();
      else startLoops();
    } else if (document.hidden && rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  });

  dom.startBtn.addEventListener('click', () => {
    if (running) {
      running = false;
      remainingMs = Math.max(0, endTimestamp - Date.now());
      endTimestamp = null;
      stopTimers();
      dom.subText.textContent = 'Paused';
      updateTextUI();
      emitState();
    } else {
      if (remainingMs <= 0) remainingMs = totalMs;
      running = true;
      endTimestamp = Date.now() + remainingMs;
      dom.subText.textContent = mode === 'focus' ? 'In the zone' : 'Recharge quietly';
      updateTextUI();
      emitState();
      startLoops();
    }
  });

  dom.resetBtn.addEventListener('click', () => setMode(mode));
  dom.modeTabs.forEach((btn) => btn.addEventListener('click', () => setMode(btn.dataset.mode)));

  function savePresets() {
    presets = {
      focus: Math.max(1, Math.min(120, Number(dom.presetFocus.value) || 25)),
      short: Math.max(1, Math.min(45, Number(dom.presetShort.value) || 5)),
      long: Math.max(1, Math.min(60, Number(dom.presetLong.value) || 15))
    };
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify(presets)); } catch (e) {}
    if (!running) setMode(mode);
  }

  [dom.presetFocus, dom.presetShort, dom.presetLong].forEach((el) => el.addEventListener('change', savePresets));

  dom.returnBtn.addEventListener('click', () => {
    if (isEmbedded) {
      postToMain({ type: 'POMO_CLOSE_EMBEDDED' });
    } else {
      if (window.opener && !window.opener.closed) {
        try { window.opener.focus(); } catch (e) {}
      }
      window.close();
    }
  });

  function handleSyncMsg(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'APP_SYNC') {
      if (Array.isArray(msg.tasks)) updateTaskOptions(msg.tasks);
      if (typeof msg.soundsEnabled === 'boolean') soundsEnabled = msg.soundsEnabled;
    } else if (msg.type === 'SETTINGS_SYNC') {
      if (typeof msg.soundsEnabled === 'boolean') soundsEnabled = msg.soundsEnabled;
    }
  }

  if (channel) channel.addEventListener('message', (e) => handleSyncMsg(e.data));
  window.addEventListener('message', (e) => handleSyncMsg(e.data));

  populateTasksFromStorage();
  updateTextUI();
  postToMain({ type: 'POMO_REQUEST_SYNC' });
})();
