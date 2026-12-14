/* luci-theme-flux — SVG charts: dual-area lines + grouped bars + sparklines */
(function (F) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  function node(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  /* Catmull-Rom -> cubic bezier smoothing */
  function smoothPath(pts) {
    if (!pts.length) return '';
    if (pts.length < 3) return 'M' + pts.map(p => p.join(' ')).join('L');
    let d = 'M' + pts[0][0] + ' ' + pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
      const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += 'C' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ',' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ',' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
    }
    return d;
  }

  function buildSeries(series, max, W, H, pad) {
    return series.map((v, i) => [
      pad.l + i * (W - pad.l - pad.r) / Math.max(1, series.length - 1),
      pad.t + (1 - F.clamp(v / max, 0, 1)) * (H - pad.t - pad.b)
    ]);
  }

  /* Axis ticks are authored in the 1000×300 viewBox but the SVG is squashed
     into a ~336×200 phone canvas with preserveAspectRatio="none" (scaleX
     ~0.34, scaleY ~0.67).  A plain <text> therefore renders ~10px TALL but
     only ~2.6px WIDE per glyph — the "faint / too small" look on mobile.
     Fix: counter-scale each label horizontally by scaleY/scaleX so glyphs
     keep their natural aspect, and anchor the transform at the label's own
     position (translate + scale) so X/Y placement stays exact.  Desktop
     (viewBox ≈ CSS size) is left untouched.

     Vertical ink: authored 14px * 0.67 squash * 1.17 bbox ratio ≈ 11px on a
     phone; 13px on desktop where there is no squash.  Colour follows
     --chart-tick (#64748B day / #94A3B8 night), set inline so the drawn value
     is the single source of truth on preview and router alike. */
  function isMobileChart() { return window.innerWidth <= 768; }
  function tickFont() { return isMobileChart() ? 14 : 13; }
  function styleTick(t) {
    t.style.setProperty('font-size', tickFont() + 'px', 'important');
    t.style.setProperty('fill', 'var(--chart-tick)', 'important');
    t.style.setProperty('font-family', 'var(--font-mono)', 'important');
    t.style.setProperty('font-variant-numeric', 'tabular-nums', 'important');
    return t;
  }
  /* Position a tick at viewBox coords (x,y).  For the X (time) axis on a
     phone we counter the viewBox squash (k = scaleY/scaleX) so the glyphs
     draw at ~1:1 aspect instead of 3× too narrow.  Y labels stay unscaled:
     right-anchored against the plot edge, counter-scaling them would push
     them off the left of the card.  `counter` opts in per call. */
  function placeTick(t, x, y, anchor, svg, counter) {
    t.setAttribute('x', x);
    t.setAttribute('y', y);
    t.setAttribute('text-anchor', anchor);
    t.removeAttribute('transform');
    if (counter && isMobileChart()) {
      const r = svg.getBoundingClientRect();
      const sx = r.width ? r.width / 1000 : 0.336;
      const sy = r.height ? r.height / 300 : 0.667;
      const k = Math.max(1, (sy / sx));
      t.setAttribute('transform', 'translate(' + x + ',' + y + ') scale(' + k.toFixed(3) + ',1)');
      t.setAttribute('x', 0);
      t.setAttribute('y', 0);
    }
    return t;
  }

  /* Y axis: five evenly spaced ticks.  The zero line reads "0 bps" as in
     the design; small ranges keep one decimal so low-rate routers still
     show a full, readable curve instead of a flat line on a 128 Mbps axis. */
  function axisLabel(v, max) {
    if (v <= 0) return '0 bps';
    if (max < 8) return (Math.round(v * 10) / 10) + ' Mbps';
    return Math.round(v) + ' Mbps';
  }

  /* Evenly spaced ticks, always including the last point.  Desktop keeps 8;
     phones thin to 5 so HH:MM labels never crowd each other. */
  function axisIndices(n) {
    if (n <= 1) return [0];
    const count = isMobileChart() ? 5 : 8;
    const out = [];
    for (let k = 0; k < count; k++) out.push(Math.round(k * (n - 1) / (count - 1)));
    return out.filter((v, i, a) => a.indexOf(v) === i);
  }

  function gridAndLabels(svg, W, H, pad, max, ticks, allGridLines) {
    const segments = ticks || 4;
    const grid = node('g', { class: 'fl-chart-grid' });
    const labels = node('g', { class: 'fl-chart-labels' });
    for (let i = 0; i <= segments; i++) {
      const y = pad.t + i * (H - pad.t - pad.b) / segments;
      /* v3.9.124 — every labelled tick gets its own dashed guide, including
         the peak tick.  `allGridLines` is kept for API compatibility; the
         design no longer allows a label-only top row. */
      grid.appendChild(node('line', { x1: pad.l, y1: y, x2: W - pad.r, y2: y, class: 'fl-grid-line' }));
      const t = styleTick(node('text', { class: 'fl-grid-label' }));
      placeTick(t, pad.l - 8, y + 4, 'end', svg, false);
      t.textContent = axisLabel(max - i * max / segments, max);
      labels.appendChild(t);
    }
    svg.appendChild(grid);
    svg.appendChild(labels);
    return labels;
  }

  /* ---------- 15-minute view: dual smoothed area curves ----------------- */
  F.AreaChart = function (opts) {
    const W = opts.width || 1000, H = opts.height || 300;
    /* On phones the left gutter only has to hold the (unscaled) Y labels;
       trim it so the curve starts closer to the card edge and fills width. */
    const pad = opts.pad || (isMobileChart()
      ? { l: 56, r: 4, t: 14, b: 30 }
      : { l: 68, r: 8, t: 14, b: 30 });
    const ticks = opts.ticks || 4;
    const svg = node('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'fl-area-svg' });
    const defs = node('defs', {});
    /* v3.9.111 — translucent instrument fill: bright 0.26 at the curve,
       fading to a near-clear 0.02 at the baseline.  --rate-rx/--rate-tx are
       dark-fixed bright cyan / indigo (day = theme colour), so the wash always
       matches its own line. */
    const g1 = node('linearGradient', { id: 'flux-rx-grad', x1: 0, y1: 0, x2: 0, y2: 1 });
    g1.appendChild(node('stop', { offset: '0%', 'stop-color': 'var(--rate-rx)', 'stop-opacity': .26 }));
    g1.appendChild(node('stop', { offset: '100%', 'stop-color': 'var(--rate-rx)', 'stop-opacity': .02 }));
    const g2 = node('linearGradient', { id: 'flux-tx-grad', x1: 0, y1: 0, x2: 0, y2: 1 });
    g2.appendChild(node('stop', { offset: '0%', 'stop-color': 'var(--rate-tx)', 'stop-opacity': .26 }));
    g2.appendChild(node('stop', { offset: '100%', 'stop-color': 'var(--rate-tx)', 'stop-opacity': .02 }));
    defs.appendChild(g1); defs.appendChild(g2); svg.appendChild(defs);

    const initMax = opts.max || 128;
    const yLabels = gridAndLabels(svg, W, H, pad, initMax, ticks, opts.allGridLines);
    const areaGroup = node('g', {});
    const lineGroup = node('g', {});
    svg.appendChild(areaGroup); svg.appendChild(lineGroup);
    const xAxis = node('g', { class: 'fl-chart-xaxis' });
    svg.appendChild(xAxis);

    const api = {
      el: svg,
      update(rx, tx, maxV, times) {
        const m = maxV || initMax;
        /* keep the axis in sync with the auto-scaled max */
        [...yLabels.children].forEach((t, i) => { t.textContent = axisLabel(m - i * m / ticks, m); });
        areaGroup.innerHTML = ''; lineGroup.innerHTML = ''; xAxis.innerHTML = '';
        const draw = (series, color, fill, cls) => {
          if (!series || !series.length) return;
          const pts = buildSeries(series, m, W, H, pad);
          const line = smoothPath(pts);
          const area = line + `L${pts[pts.length - 1][0]} ${H - pad.b}L${pts[0][0]} ${H - pad.b}Z`;
          areaGroup.appendChild(node('path', { d: area, fill: fill, class: 'fl-area' }));
          lineGroup.appendChild(node('path', { d: line, stroke: color, 'stroke-width': 2, fill: 'none', class: 'fl-line ' + cls }));
        };
        draw(tx, 'var(--rate-tx)', 'url(#flux-tx-grad)', 'tx');
        draw(rx, 'var(--rate-rx)', 'url(#flux-rx-grad)', 'rx');

        if (times && times.length) {
          const n = times.length;
          axisIndices(n).forEach(i => {
            const x = pad.l + i * (W - pad.l - pad.r) / Math.max(1, n - 1);
            const t = styleTick(node('text', { class: 'fl-grid-label' }));
            placeTick(t, x, H - 8, 'middle', svg, true);
            t.textContent = times[i]; xAxis.appendChild(t);
          });
        }
      }
    };
    return api;
  };

  /* ---------- today / 7-day view: grouped bar chart --------------------- */
  F.BarChart = function (opts) {
    const W = opts.width || 1000, H = opts.height || 300;
    const pad = isMobileChart()
      ? { l: 56, r: 4, t: 14, b: 30 }
      : { l: 68, r: 8, t: 14, b: 30 };
    const svg = node('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'fl-bar-svg' });
    const defs = node('defs', {});
    const g1 = node('linearGradient', { id: 'flux-bar-rx', x1: 0, y1: 0, x2: 0, y2: 1 });
    g1.appendChild(node('stop', { offset: '0%', 'stop-color': 'var(--theme-primary)', 'stop-opacity': .95 }));
    g1.appendChild(node('stop', { offset: '100%', 'stop-color': 'var(--theme-primary)', 'stop-opacity': .35 }));
    const g2 = node('linearGradient', { id: 'flux-bar-tx', x1: 0, y1: 0, x2: 0, y2: 1 });
    g2.appendChild(node('stop', { offset: '0%', 'stop-color': 'var(--theme-secondary)', 'stop-opacity': .9 }));
    g2.appendChild(node('stop', { offset: '100%', 'stop-color': 'var(--theme-secondary)', 'stop-opacity': .3 }));
    defs.appendChild(g1); defs.appendChild(g2); svg.appendChild(defs);

    const initMax = opts.max || 128;
    const yLabels = gridAndLabels(svg, W, H, pad, initMax);
    const barGroup = node('g', {}); svg.appendChild(barGroup);
    const xAxis = node('g', { class: 'fl-chart-xaxis' }); svg.appendChild(xAxis);

    const api = {
      el: svg,
      update(rx, tx, maxV, labels) {
        const m = maxV || initMax;
        [...yLabels.children].forEach((t, i) => { t.textContent = axisLabel(m - i * m / 4, m); });
        barGroup.innerHTML = ''; xAxis.innerHTML = '';

        const hasRx = !!(rx && rx.length), hasTx = !!(tx && tx.length);
        const n = Math.max(hasRx ? rx.length : 0, hasTx ? tx.length : 0, 1);
        const groups = (hasRx && hasTx) ? 2 : 1;
        const groupW = (W - pad.l - pad.r) / n;
        const bw = Math.max(3, Math.min(groups === 2 ? 20 : 30, groupW * (groups === 2 ? .32 : .5)));
        const gap = Math.max(2, groupW * .06);
        const base = H - pad.b;

        const bar = (v, x, fill) => {
          const h = Math.max(2, F.clamp(v / m, 0, 1) * (H - pad.t - pad.b));
          barGroup.appendChild(node('rect', {
            x: x.toFixed(1), y: (base - h).toFixed(1), width: bw.toFixed(1), height: h.toFixed(1),
            rx: Math.min(3, bw / 2), fill: fill, class: 'fl-bar-col'
          }));
        };

        for (let i = 0; i < n; i++) {
          const cx = pad.l + groupW * (i + .5);
          if (groups === 2) {
            if (hasRx) bar(rx[i] || 0, cx - bw - gap / 2, 'url(#flux-bar-rx)');
            if (hasTx) bar(tx[i] || 0, cx + gap / 2, 'url(#flux-bar-tx)');
          } else {
            const series = hasRx ? rx : tx;
            bar(series[i] || 0, cx - bw / 2, hasRx ? 'url(#flux-bar-rx)' : 'url(#flux-bar-tx)');
          }
        }

        if (labels && labels.length) {
          axisIndices(n).forEach(i => {
            const x = pad.l + groupW * (i + .5);
            const t = styleTick(node('text', { class: 'fl-grid-label' }));
            placeTick(t, x, H - 8, 'middle', svg, true);
            t.textContent = labels[i] || ''; xAxis.appendChild(t);
          });
        }
      }
    };
    return api;
  };

  /* Tiny inline sparkline for table rows / KPI cards.
     A zero-rate device ("0 bps") must read as a quiet flat line hugging the
     bottom of the strip — never a random-looking wave.  The caller may also
     pass { flat: true } when the device's current rate is zero even though
     its history still holds older non-zero samples. */
  F.sparkline = function (series, color, opts) {
    const o = opts || {};
    const W = o.width || 84, H = o.height || 22;
    const svg = node('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'fl-spark' });
    const allZero = !series.length || series.every(v => !(v > 0));
    const flat = o.flat === true || allZero;
    const values = flat ? series.map(() => 0) : series;
    /* Shared table scale (opts.max, same unit as series) keeps every device's
       mini-chart on one axis: low rates hug the bottom and only a real large
       transfer lifts a wave.  Without it each chart auto-fits its own peak,
       so a 1.9 Kbps device fills the whole strip as a giant colour block.
       Callers that omit max (KPI cards) keep the old per-chart auto-fit. */
    const max = (o.max > 0) ? o.max : (flat ? 1 : Math.max(1, ...series) * 1.15);
    /* v3.9.139 — 2px left/right insets keep the round stroke cap and the
       gradient fill clear of the SVG viewport edge, killing the right-hand
       "hair" that poked past the fade mask. CSS also clips via overflow. */
    const PAD_L = 2, PAD_R = 2;
    const pts = buildSeries(values, max, W, H, { l: PAD_L, r: PAD_R, t: 2, b: 2 });
    const d = flat
      ? `M${PAD_L} ${H - 2.5}L${W - PAD_R} ${H - 2.5}`
      : smoothPath(pts);
    if (flat) {
      /* No gradient / area fill for an idle line — a crisp 1px baseline. */
      svg.classList.add('is-flat');
      svg.appendChild(node('path', {
        d, stroke: color, 'stroke-width': 1.4, fill: 'none',
        'stroke-linecap': 'round', 'stroke-opacity': .55
      }));
      return svg;
    }
    const fill = d + `L${pts[pts.length - 1][0]} ${H}L${PAD_L} ${H}Z`;
    const gid = 'fl-spark-' + Math.random().toString(36).slice(2, 8);
    const defs = node('defs', {});
    const g = node('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
    g.appendChild(node('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': .3 }));
    g.appendChild(node('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': 0 }));
    defs.appendChild(g); svg.appendChild(defs);
    svg.appendChild(node('path', { d: fill, fill: `url(#${gid})` }));
    svg.appendChild(node('path', { d: d, stroke: color, 'stroke-width': 1.6, fill: 'none', 'stroke-linecap': 'round' }));
    return svg;
  };
})(window.Flux);
