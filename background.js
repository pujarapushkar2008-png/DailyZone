/* ==========================================================================
   DailyZone — Lightweight Pooled Particle Canvas (0.5x Resolution)
   High: 20 particles | Medium: 8 particles | Low: 0 (stopped)
   ========================================================================== */
(function (global) {
  'use strict';

  const MAX_POOL = 20;

  const DailyBackground = {
    canvas: null,
    ctx: null,
    pool: [],
    activeCount: MAX_POOL,
    tier: 'high',
    rafId: null,
    running: false,
    width: 0,
    height: 0,
    targetX: 0,
    targetY: 0,
    mouseX: 0,
    mouseY: 0,
    lastDraw: 0,

    init(canvasEl) {
      this.canvas = canvasEl;
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      this.resize();

      for (let i = 0; i < MAX_POOL; i++) {
        this.pool.push(this.resetParticle({
          x: 0, y: 0, r: 1, vy: -0.2, vx: 0, alpha: 0.4, phase: 0, layer: 1, isGold: true
        }, true));
      }

      window.addEventListener('resize', () => this.resize(), { passive: true });
      window.addEventListener('pointermove', (e) => {
        if (this.tier === 'low') return;
        this.targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        this.targetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      }, { passive: true });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          document.documentElement.classList.add('tab-hidden');
          this.stop();
        } else {
          document.documentElement.classList.remove('tab-hidden');
          if (this.activeCount > 0) this.start();
        }
      });
    },

    setTier(tier) {
      this.tier = tier;
      this.activeCount = tier === 'high' ? 20 : (tier === 'medium' ? 8 : 0);
      if (this.activeCount === 0) {
        this.stop();
        if (this.ctx) this.ctx.clearRect(0, 0, this.width, this.height);
      } else {
        this.start();
      }
    },

    resize() {
      if (!this.canvas) return;
      // 0.5x canvas resolution for minimal fillrate cost
      this.width = Math.max(160, Math.floor(window.innerWidth * 0.5));
      this.height = Math.max(240, Math.floor(window.innerHeight * 0.5));
      this.canvas.width = this.width;
      this.canvas.height = this.height;
    },

    resetParticle(p, randomY) {
      const layer = 0.5 + Math.random() * 0.7;
      p.x = Math.random() * this.width;
      p.y = randomY ? Math.random() * this.height : this.height + 8;
      p.r = (0.7 + Math.random() * 1.1) * layer;
      p.vy = -(0.12 + Math.random() * 0.22) * layer;
      p.vx = (Math.random() - 0.5) * 0.1;
      p.alpha = 0.22 + Math.random() * 0.42;
      p.phase = Math.random() * Math.PI * 2;
      p.layer = layer;
      p.isGold = Math.random() > 0.4;
      return p;
    },

    start() {
      if (this.running || !this.ctx || this.activeCount <= 0 || document.hidden) return;
      this.running = true;
      this.lastDraw = performance.now();

      const loop = (now) => {
        if (!this.running) return;
        const minMs = this.tier === 'medium' ? 33 : 16;
        if (now - this.lastDraw >= minMs) {
          this.lastDraw = now;
          this.draw();
        }
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    },

    stop() {
      this.running = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    },

    draw() {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.clearRect(0, 0, this.width, this.height);

      this.mouseX += (this.targetX - this.mouseX) * 0.05;
      this.mouseY += (this.targetY - this.mouseY) * 0.05;

      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const goldStyle = isDark ? 'rgba(216,183,122,0.72)' : 'rgba(201,166,107,0.75)';
      const roseStyle = isDark ? 'rgba(224,122,138,0.52)' : 'rgba(140,47,63,0.34)';

      for (let i = 0; i < this.activeCount; i++) {
        const p = this.pool[i];
        p.y += p.vy;
        p.x += p.vx;
        if (p.y < -8 || p.x < -8 || p.x > this.width + 8) {
          this.resetParticle(p, false);
          continue;
        }
        const px = p.x + this.mouseX * 8 * p.layer;
        const py = p.y + this.mouseY * 6 * p.layer;
        ctx.fillStyle = p.isGold ? goldStyle : roseStyle;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  global.DailyBackground = DailyBackground;
})(window);
