/**
 * NAD Atlas — Interactive Vector World Map Engine (v2 with 176 Natural Earth Country Borders)
 * Supports 3 distinct cartographic themes:
 *   - 'cartographic'     : Warm ivory landmasses, fine country borders, soft parchment sea, regional labels & UAM burgundy diamonds
 *   - 'dark-wine'        : Deep wine-charcoal ocean, plum-slate countries, luminous sage/cream/rose-gold markers
 *   - 'regional-bubbles' : High-contrast light slate-ivory map with density glow + interactive regional count pills that expand on zoom
 */
(function (root) {
  "use strict";

  const REGION_COLORS_LIGHT = {
    Africa: "#660b3b",
    Eurasia: "#36384c",
    Australia: "#a65d37",
    "South America": "#45753d",
    Papunesia: "#8c4e73",
    "North America": "#856a3e",
    Unknown: "#8c8791",
  };

  const REGION_COLORS_DARK = {
    Africa: "#f08fa8",
    Eurasia: "#e9dccd",
    Australia: "#f2a878",
    "South America": "#96c486",
    Papunesia: "#d99bc4",
    "North America": "#dfd095",
    Unknown: "#b8aeb5",
  };

  const REGION_LABELS = [
    { name: "North America", lon: -101, lat: 44 },
    { name: "South America", lon: -60, lat: -15 },
    { name: "Eurasia", lon: 62, lat: 52 },
    { name: "Africa", lon: 18, lat: 6 },
    { name: "Papunesia", lon: 138, lat: -2 },
    { name: "Australia", lon: 134, lat: -25 },
  ];

  const REGION_VIEWS = {
    "": { cx: 12, cy: 14, zoom: 1.0 },
    Africa: { cx: 18, cy: 2, zoom: 2.35 },
    Eurasia: { cx: 65, cy: 46, zoom: 1.85 },
    Australia: { cx: 134, cy: -25, zoom: 3.1 },
    "South America": { cx: -61, cy: -16, zoom: 2.45 },
    Papunesia: { cx: 138, cy: -3, zoom: 2.75 },
    "North America": { cx: -102, cy: 42, zoom: 2.25 },
  };

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Failed to load " + src));
      document.head.appendChild(s);
    });
  }

  async function ensureCatalogAndLand() {
    const tasks = [];
    if (!window.__NAD_WORLD_COUNTRIES__) tasks.push(loadScript("data/world-countries.js"));
    if (!window.__NAD_CATALOG__) tasks.push(loadScript("data/catalog.js"));
    await Promise.all(tasks);
    return {
      countries: window.__NAD_WORLD_COUNTRIES__ || [],
      land: window.__NAD_WORLD_COUNTRIES__ || [], // backward compatibility
      catalog: window.__NAD_CATALOG__,
    };
  }

  class NADWorldMap {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.opts = Object.assign(
        {
          interactive: false,
          theme: "cartographic", // 'cartographic' | 'dark-wine' | 'regional-bubbles'
          mode: "points",        // 'points' | 'density'
          region: "",
          family: "",
          tier: "",
          searchQuery: "",
          selectedId: null,
          onHover: null,
          onSelect: null,
        },
        opts || {}
      );
      this.countries = [];
      this.allLanguages = [];
      this.filtered = [];
      this.regionCounts = {};
      this.view = { cx: 12, cy: 14, zoom: 1.0 };
      this.dragging = false;
      this.dragStart = null;
      this.didDrag = false;
      this.hovered = null;

      this.resize();
      window.addEventListener("resize", () => {
        this.resize();
        this.render();
      });

      if (this.opts.interactive) this._bindInteraction();
    }

    setData(countriesOrLand, languages) {
      this.countries = countriesOrLand || [];
      this.allLanguages = languages.filter(
        (l) => typeof l.lat === "number" && typeof l.lon === "number"
      );
      this.regionCounts = {};
      this.allLanguages.forEach((l) => {
        const a = l.macroarea || "Unknown";
        this.regionCounts[a] = (this.regionCounts[a] || 0) + 1;
      });
      this.applyFilters();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = Math.max(200, Math.round(rect.width));
      this.h = Math.max(140, Math.round(rect.height));
      this.canvas.width = this.w * dpr;
      this.canvas.height = this.h * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    project(lon, lat) {
      const baseScale = Math.min(this.w / 356, this.h / 142);
      const scale = baseScale * this.view.zoom;
      const x = this.w / 2 + (lon - this.view.cx) * scale;
      const y = this.h / 2 - (lat - this.view.cy) * scale;
      return [x, y];
    }

    unproject(x, y) {
      const baseScale = Math.min(this.w / 356, this.h / 142);
      const scale = baseScale * this.view.zoom;
      return [
        this.view.cx + (x - this.w / 2) / scale,
        this.view.cy - (y - this.h / 2) / scale,
      ];
    }

    applyFilters() {
      const { region, family, tier, searchQuery } = this.opts;
      const q = (searchQuery || "").trim().toLowerCase();
      this.filtered = this.allLanguages.filter((l) => {
        if (region && l.macroarea !== region) return false;
        if (family && l.family !== family) return false;
        if (tier && l.tier !== tier) return false;
        if (q) {
          return (
            l.name.toLowerCase().includes(q) ||
            (l.glottocode && l.glottocode.toLowerCase().includes(q)) ||
            (l.iso6393 && l.iso6393.toLowerCase().includes(q)) ||
            (l.family && l.family.toLowerCase().includes(q))
          );
        }
        return true;
      });
      this.render();
      return this.filtered;
    }

    focusRegion(region) {
      const target = REGION_VIEWS[region] || REGION_VIEWS[""];
      this.view = { cx: target.cx, cy: target.cy, zoom: target.zoom };
      this.render();
    }

    focusLanguage(lang) {
      if (!lang || typeof lang.lon !== "number") return;
      this.opts.selectedId = lang.id;
      this.view = { cx: lang.lon, cy: lang.lat, zoom: Math.max(this.view.zoom, 3.2) };
      this.render();
    }

    zoomBy(factor) {
      this.view.zoom = Math.max(1.0, Math.min(12, this.view.zoom * factor));
      this.render();
    }

    resetView() {
      this.view = { cx: 12, cy: 14, zoom: 1.0 };
      this.render();
    }

    _drawDiamond(ctx, x, y, r) {
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
    }

    render() {
      const ctx = this.ctx;
      if (!ctx || !this.w) return;
      const theme = this.opts.theme || "cartographic";
      const isDark = theme === "dark-wine";
      const isBubbles = theme === "regional-bubbles";
      const colors = isDark ? REGION_COLORS_DARK : REGION_COLORS_LIGHT;

      // 1. Ocean background
      if (isDark) {
        const bg = ctx.createLinearGradient(0, 0, 0, this.h);
        bg.addColorStop(0, "#170912");
        bg.addColorStop(1, "#220d19");
        ctx.fillStyle = bg;
      } else if (isBubbles) {
        ctx.fillStyle = "#eef1f5";
      } else {
        ctx.fillStyle = "#ebe3d5";
      }
      ctx.fillRect(0, 0, this.w, this.h);

      // 2. Graticule lines
      ctx.strokeStyle = isDark
        ? "rgba(233, 220, 205, 0.08)"
        : isBubbles
        ? "rgba(100, 112, 130, 0.14)"
        : "rgba(155, 136, 116, 0.24)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let lon = -150; lon <= 180; lon += 30) {
        const [x1, y1] = this.project(lon, 82);
        const [x2, y2] = this.project(lon, -58);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      for (let lat = -30; lat <= 60; lat += 30) {
        const [x1, y1] = this.project(-180, lat);
        const [x2, y2] = this.project(180, lat);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();

      // Equator subtle accent
      ctx.strokeStyle = isDark ? "rgba(227, 186, 179, 0.16)" : "rgba(102, 11, 59, 0.14)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      const [eq1x, eq1y] = this.project(-180, 0);
      const [eq2x, eq2y] = this.project(180, 0);
      ctx.moveTo(eq1x, eq1y);
      ctx.lineTo(eq2x, eq2y);
      ctx.stroke();
      ctx.setLineDash([]);

      // 3. Draw 176 Countries with crisp borders
      ctx.fillStyle = isDark ? "#2d1624" : isBubbles ? "#ffffff" : "#fcfaf6";
      ctx.strokeStyle = isDark ? "#5d364b" : isBubbles ? "#cfd6df" : "#cbbba8";
      ctx.lineWidth = Math.min(1.1, 0.65 * Math.sqrt(this.view.zoom));

      for (let c = 0; c < this.countries.length; c++) {
        const country = this.countries[c];
        // Handle both country-array-of-rings and flat ring fallback
        const rings = Array.isArray(country[0]) && Array.isArray(country[0][0]) ? country : [country];
        ctx.beginPath();
        for (let r = 0; r < rings.length; r++) {
          const ring = rings[r];
          for (let i = 0; i < ring.length; i++) {
            const [x, y] = this.project(ring[i][0], ring[i][1]);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
      }

      // 4. Density / concentration heatmap (for 'density' mode OR 'regional-bubbles' theme)
      if (this.opts.mode === "density" || isBubbles) {
        const rad = Math.max(12, Math.min(28, 16 * Math.sqrt(this.view.zoom)));
        ctx.save();
        for (let i = 0; i < this.filtered.length; i++) {
          const l = this.filtered[i];
          const [x, y] = this.project(l.lon, l.lat);
          if (x < -rad || x > this.w + rad || y < -rad || y > this.h + rad) continue;
          const grad = ctx.createRadialGradient(x, y, 0, x, y, rad);
          if (isBubbles) {
            grad.addColorStop(0, "rgba(102, 11, 59, 0.16)");
            grad.addColorStop(0.6, "rgba(132, 153, 116, 0.07)");
            grad.addColorStop(1, "rgba(132, 153, 116, 0)");
          } else {
            grad.addColorStop(0, "rgba(102, 11, 59, 0.22)");
            grad.addColorStop(0.55, "rgba(132, 153, 116, 0.09)");
            grad.addColorStop(1, "rgba(132, 153, 116, 0)");
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. Draw Language Points
      const baseR = this.opts.interactive
        ? Math.max(2.3, Math.min(5.2, 2.4 * Math.pow(this.view.zoom, 0.35)))
        : 2.0;

      const uamPoints = [];
      let selectedLang = null;

      for (let i = 0; i < this.filtered.length; i++) {
        const l = this.filtered[i];
        if (l.id === this.opts.selectedId) selectedLang = l;
        if (l.tier === "uam_curated") {
          uamPoints.push(l);
          continue;
        }
        const [x, y] = this.project(l.lon, l.lat);
        if (x < -8 || x > this.w + 8 || y < -8 || y > this.h + 8) continue;

        ctx.beginPath();
        ctx.arc(x, y, this.opts.mode === "density" ? baseR * 0.65 : baseR, 0, Math.PI * 2);
        ctx.fillStyle = colors[l.macroarea] || colors.Unknown;
        ctx.globalAlpha = isDark ? 0.86 : isBubbles ? 0.65 : 0.82;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 6. Draw UAM Curated reference profiles as crisp high-contrast diamonds/stars
      for (let i = 0; i < uamPoints.length; i++) {
        const l = uamPoints[i];
        const [x, y] = this.project(l.lon, l.lat);
        if (x < -14 || x > this.w + 14 || y < -14 || y > this.h + 14) continue;
        const r = baseR + 3.2;
        if (isDark) {
          // Soft luminous halo
          ctx.beginPath();
          ctx.arc(x, y, r + 3.5, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(242, 139, 156, 0.28)";
          ctx.fill();
        }
        this._drawDiamond(ctx, x, y, r);
        ctx.fillStyle = isDark ? "#f6c88f" : "#660b3b";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = isDark ? "#1e0812" : "#ffffff";
        ctx.stroke();
      }

      // 7. Theme-specific overlays: Regional labels (cartographic) or Interactive Regional Summary Pills (regional-bubbles)
      if (theme === "cartographic" && this.view.zoom < 1.7) {
        ctx.font = "600 10px Inter, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        REGION_LABELS.forEach((rl) => {
          const [x, y] = this.project(rl.lon, rl.lat);
          ctx.fillStyle = "rgba(54, 56, 76, 0.55)";
          ctx.fillText(rl.name.toUpperCase(), x, y - 16);
        });
      }

      if (isBubbles && this.view.zoom < 1.85) {
        this._bubbleHitBoxes = [];
        ctx.font = "700 11px Inter, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        REGION_LABELS.forEach((rl) => {
          const cnt = this.regionCounts[rl.name] || 0;
          if (!cnt) return;
          const [x, y] = this.project(rl.lon, rl.lat);
          const text = `${rl.name} · ${cnt}`;
          const tw = ctx.measureText(text).width + 18;
          const th = 24;
          const bx = x - tw / 2;
          const by = y - th / 2;
          this._bubbleHitBoxes.push({ region: rl.name, x: bx, y: by, w: tw, h: th });

          ctx.fillStyle = "rgba(30, 8, 18, 0.88)";
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, th, 12);
          ctx.fill();
          ctx.strokeStyle = "rgba(233, 220, 205, 0.6)";
          ctx.lineWidth = 1.2;
          ctx.stroke();

          ctx.fillStyle = "#faf7f3";
          ctx.fillText(text, x, y + 0.5);
        });
      } else {
        this._bubbleHitBoxes = [];
      }

      // 8. Highlight hovered / selected language
      const highlight = selectedLang || this.hovered;
      if (highlight) {
        const [x, y] = this.project(highlight.lon, highlight.lat);
        ctx.beginPath();
        ctx.arc(x, y, baseR + 6.5, 0, Math.PI * 2);
        ctx.strokeStyle = isDark ? "#f6c88f" : "#660b3b";
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, baseR + 2.5, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "#f6c88f" : "#660b3b";
        ctx.fill();
        ctx.strokeStyle = isDark ? "#1e0812" : "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    _hitTestBubble(mx, my) {
      if (!this._bubbleHitBoxes) return null;
      for (const b of this._bubbleHitBoxes) {
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) return b.region;
      }
      return null;
    }

    _hitTest(mx, my) {
      let best = null;
      let bestDist = 11;
      for (let i = 0; i < this.filtered.length; i++) {
        const l = this.filtered[i];
        const [x, y] = this.project(l.lon, l.lat);
        const d = Math.hypot(x - mx, y - my);
        const adj = l.tier === "uam_curated" ? d - 2.5 : d;
        if (adj < bestDist) {
          bestDist = adj;
          best = l;
        }
      }
      return best;
    }

    _bindInteraction() {
      const c = this.canvas;
      c.addEventListener("wheel", (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.28 : 0.78;
        const rect = c.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const [lonBefore, latBefore] = this.unproject(mx, my);
        this.view.zoom = Math.max(1.0, Math.min(12, this.view.zoom * factor));
        const [lonAfter, latAfter] = this.unproject(mx, my);
        this.view.cx += lonBefore - lonAfter;
        this.view.cy += latBefore - latAfter;
        this.render();
      }, { passive: false });

      c.addEventListener("mousedown", (e) => {
        this.dragging = true;
        this.didDrag = false;
        this.dragStart = { x: e.clientX, y: e.clientY, cx: this.view.cx, cy: this.view.cy };
      });

      window.addEventListener("mousemove", (e) => {
        const rect = c.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        if (this.dragging && this.dragStart) {
          const dx = e.clientX - this.dragStart.x;
          const dy = e.clientY - this.dragStart.y;
          if (Math.hypot(dx, dy) > 3) this.didDrag = true;
          const baseScale = Math.min(this.w / 356, this.h / 142) * this.view.zoom;
          this.view.cx = Math.max(-180, Math.min(180, this.dragStart.cx - dx / baseScale));
          this.view.cy = Math.max(-58, Math.min(80, this.dragStart.cy + dy / baseScale));
          this.render();
          return;
        }

        if (mx >= 0 && mx <= this.w && my >= 0 && my <= this.h) {
          const bub = this._hitTestBubble(mx, my);
          c.style.cursor = bub ? "pointer" : "grab";
          const hit = bub ? null : this._hitTest(mx, my);
          if (hit !== this.hovered) {
            this.hovered = hit;
            this.render();
          }
          if (this.opts.onHover) this.opts.onHover(hit, mx, my);
        }
      });

      window.addEventListener("mouseup", () => {
        this.dragging = false;
        this.dragStart = null;
      });

      c.addEventListener("click", (e) => {
        if (this.didDrag) return;
        const rect = c.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        // If user clicked a regional summary pill in 'regional-bubbles' theme, zoom straight into that region!
        const bub = this._hitTestBubble(mx, my);
        if (bub) {
          this.focusRegion(bub);
          return;
        }

        const hit = this._hitTest(mx, my);
        if (hit) {
          this.opts.selectedId = hit.id;
          this.render();
          if (this.opts.onSelect) this.opts.onSelect(hit);
        }
      });
    }
  }

  root.NADMapKit = {
    REGION_COLORS: REGION_COLORS_LIGHT,
    REGION_COLORS_DARK,
    REGION_VIEWS,
    ensureCatalogAndLand,
    NADWorldMap,
  };
})(window);
