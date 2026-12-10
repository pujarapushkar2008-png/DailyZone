/* ==========================================================================
   DailyZone — Lazy-Loaded Lightweight 3D Hero Scene (3 Objects Only)
   Burgundy Sphere + Cream Rounded Cube + Gold Torus
   ========================================================================== */
(function (global) {
  'use strict';

  let threeLoadPromise = null;

  function loadThreeLib() {
    if (global.THREE) return Promise.resolve(global.THREE);
    if (threeLoadPromise) return threeLoadPromise;

    threeLoadPromise = new Promise((resolve, reject) => {
      const tryLoad = (src, fallbackSrc) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => (global.THREE ? resolve(global.THREE) : reject(new Error('THREE missing')));
        s.onerror = () => {
          if (fallbackSrc) tryLoad(fallbackSrc, null);
          else reject(new Error('Failed to load three.min.js'));
        };
        document.head.appendChild(s);
      };
      tryLoad('./js/three.min.js', './three.min.js');
    });
    return threeLoadPromise;
  }

  function createMatcapTexture(T, coreHex, midHex, rimHex, specAlpha) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');

    // Base sphere lighting gradient
    const base = ctx.createRadialGradient(44, 38, 6, 64, 64, 64);
    base.addColorStop(0.0, coreHex);
    base.addColorStop(0.55, midHex);
    base.addColorStop(1.0, rimHex);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 128, 128);

    // Warm studio rim bounce on bottom-right
    const bounce = ctx.createRadialGradient(96, 98, 2, 92, 94, 46);
    bounce.addColorStop(0.0, 'rgba(224, 122, 138, 0.45)');
    bounce.addColorStop(1.0, 'rgba(224, 122, 138, 0)');
    ctx.fillStyle = bounce;
    ctx.fillRect(0, 0, 128, 128);

    // Crisp Apple-style top-left softbox specular reflection
    const spec = ctx.createRadialGradient(40, 34, 1, 42, 36, 28);
    spec.addColorStop(0.0, `rgba(255, 250, 242, ${specAlpha})`);
    spec.addColorStop(0.5, `rgba(255, 245, 232, ${(specAlpha * 0.35).toFixed(2)})`);
    spec.addColorStop(1.0, 'rgba(255, 245, 232, 0)');
    ctx.fillStyle = spec;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function createRoundedCubeGeometry(T, size, bevel) {
    const half = size * 0.5;
    const r = Math.min(half * 0.34, bevel);
    const shape = new T.Shape();
    shape.moveTo(-half + r, -half);
    shape.lineTo(half - r, -half);
    shape.quadraticCurveTo(half, -half, half, -half + r);
    shape.lineTo(half, half - r);
    shape.quadraticCurveTo(half, half, half - r, half);
    shape.lineTo(-half + r, half);
    shape.quadraticCurveTo(-half, half, -half, half - r);
    shape.lineTo(-half, -half + r);
    shape.quadraticCurveTo(-half, -half, -half + r, -half);

    const geom = new T.ExtrudeGeometry(shape, {
      depth: size - bevel * 1.3,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: bevel * 0.65,
      bevelThickness: bevel * 0.65
    });
    geom.center();
    return geom;
  }

  const DailyThree = {
    canvas: null,
    fallbackEl: null,
    tier: 'high',
    onTodayTab: true,
    inViewport: true,
    renderer: null,
    scene: null,
    camera: null,
    envTex: null,
    handles: null,
    rafId: null,
    observer: null,
    progress: 0,
    prevProgress: 0,
    targetX: 0,
    targetY: 0,
    smoothX: 0,
    smoothY: 0,
    lastDrawTime: 0,
    contextLost: false,
    idlePaused: false,
    mountTimerId: null,

    init({ heroCanvas, heroFallback }) {
      this.canvas = heroCanvas;
      this.fallbackEl = heroFallback;
      if (!this.canvas) return;

      this.observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          this.inViewport = entry.isIntersecting;
          if (this.inViewport) this.startLoop();
          else this.stopLoop();
        });
      }, { threshold: 0.05 });
      this.observer.observe(this.canvas);

      window.addEventListener('pointermove', (e) => {
        if (this.tier === 'low' || !this.onTodayTab) return;
        this.targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        this.targetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      }, { passive: true });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.stopLoop();
        else if (this.shouldRender()) this.startLoop();
      });

      this.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.contextLost = true;
        this.stopLoop();
        this.showFallback(true);
      });

      this.canvas.addEventListener('webglcontextrestored', () => {
        this.contextLost = false;
        this.syncLifecycle();
      });
    },

    shouldRender() {
      return this.onTodayTab && this.inViewport && !document.hidden && this.tier !== 'low' && !this.contextLost;
    },

    showFallback(useFallback) {
      if (this.canvas) this.canvas.hidden = useFallback;
      if (this.fallbackEl) this.fallbackEl.hidden = !useFallback;
    },

    setTier(tier) {
      if (this.tier === tier && (this.renderer || tier === 'low')) return;
      this.tier = tier;
      this.dispose();
      this.syncLifecycle();
    },

    setTabActive(isToday) {
      this.onTodayTab = Boolean(isToday);
      if (this.mountTimerId) {
        clearTimeout(this.mountTimerId);
        this.mountTimerId = null;
      }
      if (!this.onTodayTab) {
        this.dispose();
      } else {
        this.syncLifecycle();
      }
    },

    setProgress(progress) {
      const next = Math.max(0, Math.min(1, Number(progress) || 0));
      if (next !== this.progress) {
        this.progress = next;
        this.idlePaused = false;
        if (this.shouldRender()) this.startLoop();
      }
    },

    syncLifecycle() {
      if (this.mountTimerId) {
        clearTimeout(this.mountTimerId);
        this.mountTimerId = null;
      }
      if (this.tier === 'low' || !this.onTodayTab || this.contextLost) {
        this.dispose();
        this.showFallback(true);
        return;
      }

      if (this.renderer) {
        this.startLoop();
        return;
      }

      // Show lightweight SVG fallback until Three.js finishes lazy-loading
      this.showFallback(true);
      this.mountTimerId = setTimeout(() => {
        this.mountTimerId = null;
        if (this.tier === 'low' || !this.onTodayTab || this.contextLost) return;
        loadThreeLib()
          .then((T) => {
            if (this.tier === 'low' || !this.onTodayTab || this.contextLost || this.renderer) return;
            this.mount(T);
            this.showFallback(false);
            this.startLoop();
          })
          .catch(() => {
            this.showFallback(true);
          });
      }, 90);
    },

    mount(T) {
      const parent = this.canvas.parentElement;
      const w = Math.max(120, parent ? parent.clientWidth : 360);
      const h = 204;

      const renderer = new T.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: this.tier === 'high',
        powerPreference: 'default'
      });
      renderer.setPixelRatio(this.tier === 'high' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1);
      renderer.setSize(w, h, false);
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.shadowMap.enabled = false;

      const scene = new T.Scene();
      const sphereTex = createMatcapTexture(T, '#C45B6A', '#6D1F2F', '#2E0912', 0.82);
      const cubeTex = createMatcapTexture(T, '#FFFBF4', '#F1E4D1', '#BFA88E', 0.65);
      const torusTex = createMatcapTexture(T, '#F8E3B4', '#C9A66B', '#6A4E1F', 0.92);
      this.envTex = [sphereTex, cubeTex, torusTex];

      const camera = new T.PerspectiveCamera(38, w / h, 0.1, 30);
      camera.position.set(0, 0.15, 5.1);

      const root = new T.Group();
      scene.add(root);

      // 1. Burgundy Glossy Sphere (low-poly <= 24x16, zero PBR shader overhead)
      const sphereGeo = new T.SphereGeometry(0.95, 24, 16);
      const sphereMat = new T.MeshMatcapMaterial({ matcap: sphereTex, color: 0xffffff });
      const sphere = new T.Mesh(sphereGeo, sphereMat);
      sphere.position.set(-0.22, 0.1, 0);
      root.add(sphere);

      // 2. Cream Rounded Cube
      const cubeGeo = createRoundedCubeGeometry(T, 0.76, 0.14);
      const cubeMat = new T.MeshMatcapMaterial({ matcap: cubeTex, color: 0xffffff });
      const cube = new T.Mesh(cubeGeo, cubeMat);
      cube.position.set(1.18, -0.14, 0.28);
      cube.rotation.set(0.4, 0.55, 0.14);
      root.add(cube);

      // 3. Orbiting Gold Torus
      const torusGeo = new T.TorusGeometry(1.42, 0.068, 10, 32);
      const torusMat = new T.MeshMatcapMaterial({ matcap: torusTex, color: 0xffffff });
      const torus = new T.Mesh(torusGeo, torusMat);
      torus.position.copy(sphere.position);
      torus.rotation.set(1.08, 0.32, 0.1);
      root.add(torus);

      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.handles = { root, sphere, cube, torus, spinBoost: 0 };
      this.lastDrawTime = performance.now();
    },

    resize() {
      if (!this.renderer || !this.camera || !this.canvas) return;
      const parent = this.canvas.parentElement;
      if (!parent || parent.clientWidth <= 0) return;
      const w = parent.clientWidth;
      const h = 204;
      this.renderer.setPixelRatio(this.tier === 'high' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    },

    startLoop() {
      if (this.rafId || !this.renderer || !this.shouldRender()) return;
      this.lastDrawTime = performance.now();

      const loop = (now) => {
        if (!this.renderer || !this.shouldRender()) {
          this.rafId = null;
          return;
        }
        const minInterval = this.tier === 'medium' ? 32 : 15; // 30fps cap medium, 60fps high
        const elapsed = now - this.lastDrawTime;
        if (elapsed >= minInterval) {
          const dt = Math.min(0.05, elapsed / 1000);
          this.lastDrawTime = now;
          this.renderFrame(now / 1000, dt);
        }
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    },

    renderFrame(t, dt) {
      const h = this.handles;
      if (!h) return;

      if (this.progress === 1 && this.prevProgress < 1) {
        h.spinBoost = 1.0;
      }
      this.prevProgress = this.progress;
      h.spinBoost = Math.max(0, h.spinBoost - dt * 0.8);

      this.smoothX += (this.targetX - this.smoothX) * 0.08;
      this.smoothY += (this.targetY - this.smoothY) * 0.08;

      const spread = 1.2 - this.progress * 0.34;
      const glowScale = 1 + this.progress * 0.06 + h.spinBoost * 0.08;
      h.root.rotation.y += (this.smoothX * 0.32 - h.root.rotation.y) * 0.08;
      h.root.rotation.x += (this.smoothY * 0.22 - h.root.rotation.x) * 0.08;

      h.sphere.position.y = 0.1 + Math.sin(t * 1.4) * 0.08;
      h.sphere.scale.setScalar(glowScale);
      h.sphere.rotation.y += dt * (0.26 + h.spinBoost * 4.2);

      h.cube.position.x = 0.96 * spread + 0.14;
      h.cube.position.y = -0.14 + Math.cos(t * 1.2) * 0.1;
      h.cube.rotation.x += dt * (0.3 + h.spinBoost * 2.5);
      h.cube.rotation.y += dt * (0.4 + h.spinBoost * 2.8);

      h.torus.position.y = h.sphere.position.y;
      h.torus.rotation.z += dt * (0.38 + this.progress * 0.45 + h.spinBoost * 4.5);
      h.torus.scale.setScalar(0.92 + (1 - this.progress) * 0.12);

      this.renderer.render(this.scene, this.camera);
    },

    stopLoop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    },

    dispose() {
      this.stopLoop();
      if (this.scene) {
        this.scene.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) obj.material.dispose();
        });
      }
      if (Array.isArray(this.envTex)) {
        this.envTex.forEach((tx) => tx.dispose());
      } else if (this.envTex) {
        this.envTex.dispose();
      }
      if (this.renderer) this.renderer.dispose();
      this.scene = null;
      this.renderer = null;
      this.camera = null;
      this.envTex = null;
      this.handles = null;
    }
  };

  global.DailyThree = DailyThree;
})(window);
