/* ==========================================================================
   DailyZone — Lightweight Delegated Motion, Tilt, Confetti & Transitions
   Strictly transform & opacity animations; zero layout thrashing
   ========================================================================== */
(function (global) {
  'use strict';

  const DailyMotion = {
    tier: 'high',
    scrollObserver: null,
    activeTransition: null,
    scrollRaf: null,
    tiltRaf: null,
    pendingTiltEvent: null,
    hoveredCard: null,

    setTier(tier) {
      this.tier = tier;
      if (tier === 'low' && this.hoveredCard) {
        this.resetCardTilt(this.hoveredCard);
        this.hoveredCard = null;
      }
    },

    animateNumber(el, toValue, suffix = '', duration = 420) {
      if (!el) return;
      const fromValue = parseInt(el.dataset.numValue || '0', 10) || 0;
      el.dataset.numValue = String(toValue);
      if (this.tier === 'low' || fromValue === toValue) {
        el.textContent = `${toValue}${suffix}`;
        return;
      }
      const start = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = `${Math.round(fromValue + (toValue - fromValue) * eased)}${suffix}`;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },

    revealTextPerWord(el) {
      if (!el) return;
      const text = (el.dataset.rawText || el.textContent || '').trim();
      el.dataset.rawText = text;
      if (this.tier === 'low') {
        el.textContent = text;
        return;
      }
      const words = text.split(/\s+/);
      el.innerHTML = '';
      words.forEach((word, i) => {
        const wrap = document.createElement('span');
        wrap.className = 'word-mask';
        const inner = document.createElement('span');
        inner.className = 'word-rise';
        inner.style.animationDelay = `${i * 45}ms`;
        inner.textContent = word;
        wrap.appendChild(inner);
        el.appendChild(wrap);
        if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
      });
    },

    staggerView(viewEl) {
      if (!viewEl) return;
      document.documentElement.classList.add('motion-ready');
      const targets = viewEl.querySelectorAll('.stagger-item');
      targets.forEach((el, idx) => {
        if (this.tier === 'low' || idx >= 8) {
          el.style.setProperty('--stagger-delay', '0ms');
          el.classList.add('is-revealed');
          return;
        }
        el.classList.remove('is-revealed');
        el.style.setProperty('--stagger-delay', `${idx * 45}ms`);
        requestAnimationFrame(() => el.classList.add('is-revealed'));
        setTimeout(() => el.classList.add('is-revealed'), 120);
      });
      viewEl.querySelectorAll('.word-reveal-heading').forEach((h) => this.revealTextPerWord(h));
    },

    setupScrollAndDelegatedTilt(scrollEl, headerEl, heroEl) {
      if (!scrollEl) return;

      // Scroll-linked header shadow & subtle hero scale (rAF-throttled)
      scrollEl.addEventListener('scroll', () => {
        if (this.scrollRaf) return;
        this.scrollRaf = requestAnimationFrame(() => {
          this.scrollRaf = null;
          const y = scrollEl.scrollTop;
          if (headerEl) headerEl.classList.toggle('is-scrolled', y > 10);
          if (heroEl && this.tier !== 'low') {
            const p = Math.min(1, y / 180);
            heroEl.style.setProperty('--hero-scale', (1 - p * 0.04).toFixed(3));
            heroEl.style.setProperty('--hero-opacity', (1 - p * 0.18).toFixed(3));
          } else if (heroEl) {
            heroEl.style.setProperty('--hero-scale', '1');
            heroEl.style.setProperty('--hero-opacity', '1');
          }
        });
      }, { passive: true });

      // Single IntersectionObserver for card entrance (unobserves immediately)
      if (this.scrollObserver) this.scrollObserver.disconnect();
      this.scrollObserver = new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-viewport');
            obs.unobserve(entry.target);
          }
        });
      }, { root: scrollEl, threshold: 0.06 });

      // Single delegated pointer tilt listener (High tier only, non-touch, max 4deg)
      scrollEl.addEventListener('pointermove', (e) => {
        if (this.tier !== 'high' || e.pointerType === 'touch') return;
        const card = e.target.closest('.task-card, .habit-face-front');
        if (this.hoveredCard && this.hoveredCard !== card) {
          this.resetCardTilt(this.hoveredCard);
        }
        this.hoveredCard = card || null;
        if (!card || card.classList.contains('is-dragging')) return;

        this.pendingTiltEvent = { card, x: e.clientX, y: e.clientY };
        if (!this.tiltRaf) {
          this.tiltRaf = requestAnimationFrame(() => {
            this.tiltRaf = null;
            const info = this.pendingTiltEvent;
            if (!info || !info.card.isConnected) return;
            const rect = info.card.getBoundingClientRect();
            const px = (info.x - rect.left) / Math.max(1, rect.width) - 0.5;
            const py = (info.y - rect.top) / Math.max(1, rect.height) - 0.5;
            info.card.classList.add('is-animating');
            info.card.style.setProperty('--tilt-x', `${(-py * 4).toFixed(2)}deg`);
            info.card.style.setProperty('--tilt-y', `${(px * 4).toFixed(2)}deg`);
          });
        }
      }, { passive: true });

      scrollEl.addEventListener('pointerleave', () => {
        if (this.hoveredCard) {
          this.resetCardTilt(this.hoveredCard);
          this.hoveredCard = null;
        }
      }, { passive: true });
    },

    resetCardTilt(card) {
      if (!card) return;
      card.style.setProperty('--tilt-x', '0deg');
      card.style.setProperty('--tilt-y', '0deg');
      card.classList.remove('is-animating');
    },

    observeCardEntrance(cardEl) {
      if (!cardEl) return;
      if (this.tier === 'low' || !this.scrollObserver) {
        cardEl.classList.add('in-viewport');
        return;
      }
      this.scrollObserver.observe(cardEl);
    },

    bindMagneticButtons(rootEl) {
      if (!rootEl) return;
      rootEl.addEventListener('pointermove', (e) => {
        if (this.tier !== 'high' || e.pointerType === 'touch') return;
        const btn = e.target.closest('.magnetic-btn');
        if (!btn) return;
        const rect = btn.getBoundingClientRect();
        const dx = (e.clientX - rect.left - rect.width / 2) * 0.14;
        const dy = (e.clientY - rect.top - rect.height / 2) * 0.14;
        btn.style.setProperty('--mag-x', `${dx.toFixed(1)}px`);
        btn.style.setProperty('--mag-y', `${dy.toFixed(1)}px`);
      }, { passive: true });

      rootEl.addEventListener('pointerout', (e) => {
        const btn = e.target.closest('.magnetic-btn');
        if (btn && (!e.relatedTarget || !btn.contains(e.relatedTarget))) {
          btn.style.setProperty('--mag-x', '0px');
          btn.style.setProperty('--mag-y', '0px');
        }
      }, { passive: true });

      rootEl.addEventListener('pointerdown', (e) => {
        if (this.tier !== 'high') return;
        const btn = e.target.closest('.magnetic-btn');
        if (!btn) return;
        const rect = btn.getBoundingClientRect();
        const ripple = document.createElement('span');
        ripple.className = 'btn-ripple';
        const size = Math.max(rect.width, rect.height) * 1.3;
        ripple.style.width = `${size}px`;
        ripple.style.height = `${size}px`;
        ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
        ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
        btn.appendChild(ripple);
        setTimeout(() => ripple.remove(), 480);
      }, { passive: true });
    },

    updateLiquidBlob(navEl, blobEl, activeBtn) {
      if (!navEl || !blobEl || !activeBtn) return;
      const navRect = navEl.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      if (navRect.width === 0 || btnRect.width === 0) return;

      const left = btnRect.left - navRect.left;
      const scaleX = btnRect.width / 100; // base width is 100px in CSS
      blobEl.style.transform = `translate3d(${left.toFixed(1)}px, 0, 0) scaleX(${scaleX.toFixed(4)})`;
    },

    burstCheckboxSparkles(btnEl) {
      if (this.tier === 'low' || !btnEl) return;
      const ring = document.createElement('span');
      ring.className = 'check-sparkle-ring';
      for (let i = 0; i < 6; i++) {
        const dot = document.createElement('i');
        const ang = (i / 6) * Math.PI * 2;
        dot.style.setProperty('--sx', `${(Math.cos(ang) * 18).toFixed(1)}px`);
        dot.style.setProperty('--sy', `${(Math.sin(ang) * 18).toFixed(1)}px`);
        ring.appendChild(dot);
      }
      btnEl.appendChild(ring);
      setTimeout(() => ring.remove(), 460);
    },

    launchConfetti(shellEl, ringBezelEl) {
      if (this.tier === 'low') {
        if (ringBezelEl) {
          ringBezelEl.classList.add('is-complete-pop');
          setTimeout(() => ringBezelEl.classList.remove('is-complete-pop'), 500);
        }
        return;
      }
      if (!shellEl) return;

      const canvas = document.createElement('canvas');
      canvas.className = 'confetti-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      shellEl.appendChild(canvas);

      const rect = shellEl.getBoundingClientRect();
      canvas.width = Math.max(200, Math.floor(rect.width * 0.75));
      canvas.height = Math.max(300, Math.floor(rect.height * 0.75));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        canvas.remove();
        return;
      }

      const w = canvas.width;
      const colors = ['#6D1F2F', '#C45B6A', '#C9A66B', '#FAF3E8', '#8C2F3F'];
      const particles = Array.from({ length: 34 }, () => {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
        const spd = 3.2 + Math.random() * 5.2;
        return {
          x: w * 0.68,
          y: 120,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.2,
          s: 4 + Math.random() * 4,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 1
        };
      });

      const start = performance.now();
      const frame = (now) => {
        if (now - start > 1500) {
          canvas.remove();
          return;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let alive = false;
        for (const p of particles) {
          if (p.life <= 0) continue;
          alive = true;
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.22;
          p.life -= 0.022;
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.s, p.s * 0.75);
        }
        if (alive) requestAnimationFrame(frame);
        else canvas.remove();
      };
      requestAnimationFrame(frame);
    },

    runViewTransition(updateFn) {
      if (this.tier === 'high' && typeof document.startViewTransition === 'function') {
        if (this.activeTransition) {
          try { this.activeTransition.skipTransition(); } catch (e) {}
        }
        const vt = document.startViewTransition(() => updateFn());
        this.activeTransition = vt;
        vt.ready.catch(() => {});
        vt.finished.catch(() => {}).finally(() => {
          if (this.activeTransition === vt) this.activeTransition = null;
        });
      } else {
        updateFn();
      }
    }
  };

  global.DailyMotion = DailyMotion;
})(window);
