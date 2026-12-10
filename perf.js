/* ==========================================================================
   DailyZone — Adaptive Performance & Quality Tier System (js/perf.js)
   Tiers: "high" | "medium" | "low"
   Modes: "auto" | "high" | "medium" | "low" | "battery"
   ========================================================================== */
(function (global) {
  'use strict';

  const MODE_KEY = 'dailyzone_perf_mode';
  const REMEMBERED_TIER_KEY = 'dailyzone_perf_tier';
  const TIERS = ['high', 'medium', 'low'];

  function checkWebGLCapability() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false })
        || c.getContext('webgl', { failIfMajorPerformanceCaveat: false });
      if (!gl) return { ok: false, software: true, renderer: 'none' };

      let renderer = '';
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      }
      const lower = renderer.toLowerCase();
      const isSoftware = /swiftshader|llvmpipe|software|basic render|mesa offscreen/.test(lower);
      const loseExt = gl.getExtension('WEBGL_lose_context');
      if (loseExt) loseExt.loseContext();
      return { ok: true, software: isSoftware, renderer };
    } catch (e) {
      return { ok: false, software: true, renderer: 'error' };
    }
  }

  function detectInitialAutoTier() {
    const reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return 'low';

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && conn.saveData) return 'low';

    const cores = Number(navigator.hardwareConcurrency) || 4;
    const mem = Number(navigator.deviceMemory) || 4;
    const dpr = Number(global.devicePixelRatio) || 1;
    const glInfo = checkWebGLCapability();

    if (!glInfo.ok) return 'low';

    try {
      const remembered = localStorage.getItem(REMEMBERED_TIER_KEY);
      if (TIERS.includes(remembered)) return remembered;
    } catch (e) {}

    if (cores <= 2 || mem <= 2 || glInfo.software) {
      return glInfo.software && cores <= 2 ? 'low' : 'medium';
    }
    if (cores <= 4 || mem <= 4 || dpr > 2.5) {
      return 'medium';
    }
    return 'high';
  }

  const listeners = new Set();
  let currentMode = 'auto';
  try {
    const savedMode = localStorage.getItem(MODE_KEY);
    if (['auto', 'high', 'medium', 'low', 'battery'].includes(savedMode)) {
      currentMode = savedMode;
    }
  } catch (e) {}

  let currentTier = currentMode === 'auto'
    ? detectInitialAutoTier()
    : (currentMode === 'battery' ? 'low' : currentMode);

  function applyTierAttribute(tier) {
    document.documentElement.setAttribute('data-quality', tier);
  }

  applyTierAttribute(currentTier);

  const DailyPerf = {
    getMode() { return currentMode; },
    getTier() { return currentTier; },

    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    setMode(mode) {
      if (!['auto', 'high', 'medium', 'low', 'battery'].includes(mode)) mode = 'auto';
      currentMode = mode;
      try {
        localStorage.setItem(MODE_KEY, mode);
        if (mode === 'auto') localStorage.removeItem(REMEMBERED_TIER_KEY);
      } catch (e) {}

      const nextTier = mode === 'auto'
        ? detectInitialAutoTier()
        : (mode === 'battery' ? 'low' : mode);
      this._setTier(nextTier, false);
    },

    _setTier(nextTier, persistRemembered) {
      if (!TIERS.includes(nextTier)) return;
      const changed = nextTier !== currentTier;
      currentTier = nextTier;
      applyTierAttribute(currentTier);
      if (persistRemembered) {
        try { localStorage.setItem(REMEMBERED_TIER_KEY, currentTier); } catch (e) {}
      }
      if (changed) {
        listeners.forEach((fn) => {
          try { fn(currentTier, currentMode); } catch (e) {}
        });
      }
    },

    downgradeOneTier() {
      if (currentMode !== 'auto') return false;
      const idx = TIERS.indexOf(currentTier);
      if (idx < 0 || idx >= TIERS.length - 1) return false;
      this._setTier(TIERS[idx + 1], true);
      return true;
    },

    startFpsMonitor() {
      if (currentMode !== 'auto' || currentTier === 'low') return;

      let sampleFrames = 0;
      let sampleStart = 0;
      let rafId = null;
      let initialWindowDone = false;

      const sampleWindow = (durationMs, onResult) => {
        if (document.hidden || currentMode !== 'auto' || currentTier === 'low') return;
        sampleFrames = 0;
        sampleStart = performance.now();
        const step = (now) => {
          if (document.hidden || currentMode !== 'auto' || currentTier === 'low') return;
          sampleFrames++;
          const elapsed = now - sampleStart;
          if (elapsed < durationMs) {
            rafId = requestAnimationFrame(step);
          } else {
            const fps = (sampleFrames * 1000) / Math.max(1, elapsed);
            onResult(fps);
          }
        };
        rafId = requestAnimationFrame(step);
      };

      // First 2.5s startup FPS probe after load settle
      setTimeout(() => {
        sampleWindow(2200, (fps) => {
          initialWindowDone = true;
          if (fps < 45) {
            this.downgradeOneTier();
          }
        });
      }, 600);

      // Light periodic 900ms probe every 12s while active
      setInterval(() => {
        if (!initialWindowDone || document.hidden || currentMode !== 'auto' || currentTier === 'low') return;
        sampleWindow(900, (fps) => {
          if (fps < 45) {
            this.downgradeOneTier();
          }
        });
      }, 12000);
    }
  };

  global.DailyPerf = DailyPerf;
})(window);
