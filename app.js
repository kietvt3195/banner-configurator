/* Dynamic Banner Ordering Engine — Zero-dependency State, Pricing & Admin Sync */
(() => {
  const STORAGE_KEY = 'signcraft_banner_admin_v1';
  const FT_PER_M = 3.28084;
  const SQFT_PER_SQM = 10.7639;

  const FINISHING_GROUP_LABELS = {
    hem: 'Hemmed Edges',
    pole_pocket: 'Pole Pockets',
    eyelets: 'Eyelets / Grommets'
  };

  const DEFAULT_CONFIG = {
    materials: [
      {
        id: 'vinyl-13oz',
        name: '13oz Matte Scrim Vinyl Banner',
        spec: '13oz indoor/outdoor matte scrim · Full-color UV print · Tear & weather resistant',
        ratePerSqm: 14.50,
        allowDoubleSided: false,
        active: true
      },
      {
        id: 'vinyl-18oz',
        name: '18oz Heavy-Duty Blockout Vinyl',
        spec: '18oz rigid blockout core · Zero show-through · Rated for 2-sided street & event use',
        ratePerSqm: 21.00,
        allowDoubleSided: true,
        active: true
      },
      {
        id: 'mesh-9oz',
        name: '9oz Wind-Slit Perforated Mesh',
        spec: '70/30 airflow mesh · Built for construction fences, scaffolding & high-wind facades',
        ratePerSqm: 17.50,
        allowDoubleSided: false,
        active: true
      },
      {
        id: 'fabric-poly',
        name: 'Wrinkle-Free Polyester Display Fabric',
        spec: '9oz dye-sublimated soft fabric · Glare-free matte finish for indoor trade shows',
        ratePerSqm: 24.00,
        allowDoubleSided: false,
        active: true
      }
    ],
    finishing: [
      { id: 'hem-none', group: 'hem', label: 'Flush Cut (No Hem)', mode: 'flat', surcharge: 0.00, active: true },
      { id: 'hem-all', group: 'hem', label: 'All Sides — Heat-Welded Hem', mode: 'flat', surcharge: 6.00, active: true },
      { id: 'hem-webbing', group: 'hem', label: 'Reinforced Webbing Hem ($1.50/m perim)', mode: 'per_perimeter_m', surcharge: 1.50, active: true },

      { id: 'pole-none', group: 'pole_pocket', label: 'No Pole Pockets', mode: 'flat', surcharge: 0.00, active: true },
      { id: 'pole-tb', group: 'pole_pocket', label: 'Top & Bottom 3" Pole Pockets', mode: 'flat', surcharge: 12.00, active: true },
      { id: 'pole-lr', group: 'pole_pocket', label: 'Left & Right 3" Pole Pockets', mode: 'flat', surcharge: 12.00, active: true },
      { id: 'pole-top', group: 'pole_pocket', label: 'Top Only 3" Pole Pocket', mode: 'flat', surcharge: 7.00, active: true },

      { id: 'eye-none', group: 'eyelets', label: 'No Eyelets / Grommets', mode: 'flat', surcharge: 0.00, active: true },
      { id: 'eye-50', group: 'eyelets', label: 'Brass Eyelets Every 50 cm All Sides', mode: 'flat', surcharge: 8.00, active: true },
      { id: 'eye-corners', group: 'eyelets', label: '4 Corners Brass Eyelets Only', mode: 'flat', surcharge: 3.00, active: true }
    ],
    limits: {
      minW: 0.5,
      maxW: 15.0,
      minH: 0.5,
      maxH: 5.0,
      minOrderFloor: 25.00,
      oversizeAreaSqm: 9.0,
      rushFee: 25.00,
      doublePct: 65
    },
    upload: {
      maxMb: 25,
      allowedExts: ['pdf', 'ai', 'eps', 'png', 'jpg', 'jpeg', 'tiff']
    }
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_CONFIG);
      const parsed = JSON.parse(raw);
      if (!parsed.materials || !parsed.finishing || !parsed.limits || !parsed.upload) {
        return clone(DEFAULT_CONFIG);
      }
      return parsed;
    } catch {
      return clone(DEFAULT_CONFIG);
    }
  }

  function saveConfig() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors in sandboxed iframes
    }
  }

  let config = loadConfig();

  const state = {
    unit: 'metric', // 'metric' | 'imperial'
    widthM: 3.0,
    heightM: 1.5,
    sides: 1,
    materialId: 'vinyl-13oz',
    finishingSel: {
      hem: 'hem-all',
      pole_pocket: 'pole-none',
      eyelets: 'eye-none'
    },
    sampleTheme: 'promo', // 'promo' | 'corporate' | 'blueprint' | 'uploaded'
    artworkMode: 'upload', // 'upload' | 'guidelines'
    artworkFile: null, // { name, sizeMb, ext, valid, message, dataUrl }
    jobName: 'Grand Opening Storefront Banner',
    qty: 1,
    turnaround: 'standard',
    shipping: 'ship',
    emailProof: true,
    cart: []
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function fmtMoney(n) {
    return '$' + Number(n).toFixed(2);
  }

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 3600);
  }

  function switchView(viewName) {
    document.querySelectorAll('.mode-tab').forEach((btn) => {
      const active = btn.dataset.view === viewName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.view').forEach((v) => {
      v.classList.toggle('active', v.id === `view-${viewName}`);
    });
    if (viewName === 'admin') {
      renderAdminPanel();
    } else if (viewName === 'storefront') {
      renderStorefrontControls();
      recalcAndRender();
    }
  }

  function activeMaterials() {
    return config.materials.filter((m) => m.active);
  }

  function getSelectedMaterial() {
    const actives = activeMaterials();
    return actives.find((m) => m.id === state.materialId) || actives[0] || config.materials[0];
  }

  function activeGroupsWithOptions() {
    const groups = [];
    for (const groupKey of ['hem', 'pole_pocket', 'eyelets']) {
      const opts = config.finishing.filter((f) => f.group === groupKey && f.active);
      if (opts.length > 0) {
        groups.push({ groupKey, label: FINISHING_GROUP_LABELS[groupKey] || groupKey, opts });
      }
    }
    return groups;
  }

  function formatDimInUnit(meters) {
    return state.unit === 'metric' ? (meters).toFixed(2) : (meters * FT_PER_M).toFixed(2);
  }

  function unitSuffix() {
    return state.unit === 'metric' ? 'm' : 'ft';
  }

  function syncDimInputsFromState() {
    $('widthInput').value = formatDimInUnit(state.widthM);
    $('heightInput').value = formatDimInUnit(state.heightM);
    document.querySelectorAll('.unit-label').forEach((el) => {
      el.textContent = unitSuffix();
    });

    const lim = config.limits;
    if (state.unit === 'metric') {
      $('widthLimitHint').textContent = `Range: ${lim.minW.toFixed(2)} – ${lim.maxW.toFixed(2)} m`;
      $('heightLimitHint').textContent = `Range: ${lim.minH.toFixed(2)} – ${lim.maxH.toFixed(2)} m`;
    } else {
      $('widthLimitHint').textContent = `Range: ${(lim.minW * FT_PER_M).toFixed(1)} – ${(lim.maxW * FT_PER_M).toFixed(1)} ft`;
      $('heightLimitHint').textContent = `Range: ${(lim.minH * FT_PER_M).toFixed(1)} – ${(lim.maxH * FT_PER_M).toFixed(1)} ft`;
    }
  }

  function renderStorefrontControls() {
    // Materials select
    const mats = activeMaterials();
    const matSel = $('materialSelect');
    if (!mats.some((m) => m.id === state.materialId) && mats.length) {
      state.materialId = mats[0].id;
    }
    matSel.innerHTML = mats
      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} (${fmtMoney(m.ratePerSqm)}/m\u00b2)</option>`)
      .join('');
    matSel.value = state.materialId;

    // Finishing dropdowns dynamically controlled by Admin
    const groups = activeGroupsWithOptions();
    const finContainer = $('finishingContainer');
    finContainer.innerHTML = groups
      .map(({ groupKey, label, opts }) => {
        if (!opts.some((o) => o.id === state.finishingSel[groupKey])) {
          state.finishingSel[groupKey] = opts[0].id;
        }
        const optionsHtml = opts
          .map((o) => {
            const extra = o.surcharge > 0
              ? ` (+${fmtMoney(o.surcharge)}${o.mode === 'per_perimeter_m' ? '/m' : o.mode === 'per_sqm' ? '/m\u00b2' : ''})`
              : ' (Included)';
            return `<option value="${escapeHtml(o.id)}">${escapeHtml(o.label)}${extra}</option>`;
          })
          .join('');
        return `
          <label class="field-label" for="fin-${groupKey}">${escapeHtml(label)}</label>
          <select id="fin-${groupKey}" class="select-control finishing-select" data-group="${groupKey}">
            ${optionsHtml}
          </select>
        `;
      })
      .join('');

    document.querySelectorAll('.finishing-select').forEach((sel) => {
      sel.value = state.finishingSel[sel.dataset.group];
      sel.addEventListener('change', (e) => {
        state.finishingSel[e.target.dataset.group] = e.target.value;
        recalcAndRender();
      });
    });

    // Upload rules subtitle
    $('uploadRulesText').textContent = `Accepted: ${config.upload.allowedExts.map((x) => x.toUpperCase()).join(', ')} \u00b7 Max ${config.upload.maxMb} MB`;
    $('rushPriceLabel').textContent = `+${fmtMoney(config.limits.rushFee)}`;
    syncDimInputsFromState();
  }

  function validateDimensions() {
    const lim = config.limits;
    const errors = [];
    let wBad = false;
    let hBad = false;

    if (!Number.isFinite(state.widthM) || state.widthM < lim.minW || state.widthM > lim.maxW) {
      wBad = true;
      errors.push(`Width must be between ${lim.minW.toFixed(2)} m and ${lim.maxW.toFixed(2)} m.`);
    }
    if (!Number.isFinite(state.heightM) || state.heightM < lim.minH || state.heightM > lim.maxH) {
      hBad = true;
      errors.push(`Height must be between ${lim.minH.toFixed(2)} m and ${lim.maxH.toFixed(2)} m.`);
    }

    $('widthInput').classList.toggle('invalid', wBad);
    $('heightInput').classList.toggle('invalid', hBad);

    const box = $('dimErrorBox');
    if (errors.length) {
      box.textContent = 'Dimension out of allowed range: ' + errors.join(' ');
      box.classList.remove('hidden');
      return false;
    }
    box.classList.add('hidden');
    return true;
  }

  function computeQuote() {
    const mat = getSelectedMaterial();
    const w = Math.max(0.1, state.widthM || 0.1);
    const h = Math.max(0.1, state.heightM || 0.1);
    const areaSqm = w * h;
    const perimeterM = 2 * (w + h);

    // Enforce double-sided capability cleanly
    let sides = state.sides;
    if (sides === 2 && !mat.allowDoubleSided) {
      sides = 1;
      state.sides = 1;
      $('sidesSelect').value = '1';
      showToast(`${mat.name} is single-sided only — switched to 1 Side (use 18oz Blockout for 2-sided).`);
    }

    const materialBase = areaSqm * mat.ratePerSqm;
    const doubleSurcharge = sides === 2 ? materialBase * (config.limits.doublePct / 100) : 0;

    const finishingItems = [];
    let finishingTotal = 0;
    for (const { groupKey, label, opts } of activeGroupsWithOptions()) {
      const chosen = opts.find((o) => o.id === state.finishingSel[groupKey]) || opts[0];
      if (!chosen) continue;
      let cost = 0;
      if (chosen.mode === 'per_perimeter_m') {
        cost = perimeterM * chosen.surcharge;
      } else if (chosen.mode === 'per_sqm') {
        cost = areaSqm * chosen.surcharge;
      } else {
        cost = chosen.surcharge;
      }
      finishingTotal += cost;
      finishingItems.push({ group: label, label: chosen.label, cost, id: chosen.id, groupKey });
    }

    const rawUnit = materialBase + doubleSurcharge + finishingTotal;
    const minFloorApplied = rawUnit < config.limits.minOrderFloor;
    const unitPrice = Math.max(config.limits.minOrderFloor, rawUnit);
    const qty = Math.max(1, parseInt(state.qty, 10) || 1);
    const lineSubtotal = unitPrice * qty;
    const rushCost = state.turnaround === 'rush' ? config.limits.rushFee : 0;
    const grandTotal = lineSubtotal + rushCost;

    return {
      mat,
      w,
      h,
      areaSqm,
      perimeterM,
      sides,
      materialBase,
      doubleSurcharge,
      finishingItems,
      finishingTotal,
      minFloorApplied,
      unitPrice,
      qty,
      lineSubtotal,
      rushCost,
      grandTotal
    };
  }

  function renderBannerSvg(q) {
    const svg = $('bannerSvg');
    const lim = config.limits;
    // Scale proportionally inside 500x260 safe viewport
    const maxBoxW = 460;
    const maxBoxH = 240;
    const aspect = q.w / q.h;
    let drawW = maxBoxW;
    let drawH = drawW / aspect;
    if (drawH > maxBoxH) {
      drawH = maxBoxH;
      drawW = drawH * aspect;
    }
    drawW = Math.max(150, drawW);
    drawH = Math.max(85, drawH);

    const x = (640 - drawW) / 2;
    const y = (390 - drawH) / 2;

    const hemSelected = state.finishingSel.hem && state.finishingSel.hem !== 'hem-none';
    const poleId = state.finishingSel.pole_pocket || 'pole-none';
    const eyeId = state.finishingSel.eyelets || 'eye-none';

    const hemActive = config.finishing.some((f) => f.id === state.finishingSel.hem && f.active && f.surcharge > 0);
    const poleActive = config.finishing.some((f) => f.id === poleId && f.active && f.surcharge > 0);
    const eyeActive = config.finishing.some((f) => f.id === eyeId && f.active && f.surcharge > 0);

    // Artwork background theme
    let bgFill = 'url(#gradPromo)';
    let innerArt = '';
    if (state.sampleTheme === 'corporate') {
      bgFill = 'url(#gradCorp)';
      innerArt = `
        <text x="${x + drawW / 2}" y="${y + drawH * 0.43}" text-anchor="middle" fill="#ffffff" font-family="Inter,sans-serif" font-weight="800" font-size="${Math.max(15, Math.min(28, drawW * 0.068))}">TECH SUMMIT 2027</text>
        <text x="${x + drawW / 2}" y="${y + drawH * 0.62}" text-anchor="middle" fill="#93c5fd" font-family="Inter,sans-serif" font-weight="600" font-size="${Math.max(10, Math.min(15, drawW * 0.034))}">KEYNOTE STAGE &amp; EXHIBITION</text>
      `;
    } else if (state.sampleTheme === 'blueprint') {
      bgFill = '#f8fafc';
      innerArt = `
        <rect x="${x + 12}" y="${y + 12}" width="${drawW - 24}" height="${drawH - 24}" fill="none" stroke="#94a3b8" stroke-dasharray="4 4" stroke-width="1"/>
        <text x="${x + drawW / 2}" y="${y + drawH * 0.44}" text-anchor="middle" fill="#1e293b" font-family="Inter,sans-serif" font-weight="700" font-size="${Math.max(12, Math.min(20, drawW * 0.048))}">BLEED &amp; SAFE ZONE PROOF</text>
        <text x="${x + drawW / 2}" y="${y + drawH * 0.62}" text-anchor="middle" fill="#475569" font-family="Inter,sans-serif" font-weight="500" font-size="${Math.max(10, Math.min(13, drawW * 0.03))}">150 DPI CMYK &middot; ${q.w.toFixed(2)}m &times; ${q.h.toFixed(2)}m</text>
      `;
    } else if (state.sampleTheme === 'uploaded' && state.artworkFile && state.artworkFile.dataUrl) {
      bgFill = '#ffffff';
      innerArt = `<image href="${state.artworkFile.dataUrl}" x="${x}" y="${y}" width="${drawW}" height="${drawH}" preserveAspectRatio="xMidYMid slice"/>`;
    } else {
      innerArt = `
        <text x="${x + drawW / 2}" y="${y + drawH * 0.42}" text-anchor="middle" fill="#9d174d" font-family="Inter,sans-serif" font-weight="800" font-size="${Math.max(16, Math.min(34, drawW * 0.082))}" letter-spacing="0.02em">GRAND OPENING</text>
        <text x="${x + drawW / 2}" y="${y + drawH * 0.63}" text-anchor="middle" fill="#701a75" font-family="Inter,sans-serif" font-weight="700" font-size="${Math.max(11, Math.min(18, drawW * 0.042))}">CUSTOM PRINTED BANNER &middot; 24H</text>
      `;
    }

    // Pole pockets overlay
    let poleOverlay = '';
    if (poleActive) {
      if (poleId === 'pole-tb' || poleId === 'pole-top') {
        poleOverlay += `<rect x="${x}" y="${y}" width="${drawW}" height="12" fill="rgba(15,23,42,0.18)" stroke="#334155" stroke-width="0.8" stroke-dasharray="3 2"/>`;
        if (poleId === 'pole-tb') {
          poleOverlay += `<rect x="${x}" y="${y + drawH - 12}" width="${drawW}" height="12" fill="rgba(15,23,42,0.18)" stroke="#334155" stroke-width="0.8" stroke-dasharray="3 2"/>`;
        }
      } else if (poleId === 'pole-lr') {
        poleOverlay += `<rect x="${x}" y="${y}" width="12" height="${drawH}" fill="rgba(15,23,42,0.18)" stroke="#334155" stroke-width="0.8" stroke-dasharray="3 2"/>`;
        poleOverlay += `<rect x="${x + drawW - 12}" y="${y}" width="12" height="${drawH}" fill="rgba(15,23,42,0.18)" stroke="#334155" stroke-width="0.8" stroke-dasharray="3 2"/>`;
      }
    }

    // Eyelets / Grommets rings
    let eyeletsOverlay = '';
    if (eyeActive) {
      const pts = [];
      const pad = 9;
      if (eyeId === 'eye-corners') {
        pts.push([x + pad, y + pad], [x + drawW - pad, y + pad], [x + pad, y + drawH - pad], [x + drawW - pad, y + drawH - pad]);
      } else {
        const countX = Math.max(3, Math.min(9, Math.round(q.w / 0.5) + 1));
        for (let i = 0; i < countX; i++) {
          const px = x + pad + (i * (drawW - pad * 2)) / (countX - 1);
          pts.push([px, y + pad], [px, y + drawH - pad]);
        }
      }
      eyeletsOverlay = pts
        .map(([cx, cy]) => `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.2" fill="#e2e8f0" stroke="#475569" stroke-width="1.5"/>`)
        .join('');
    }

    const hemOverlay = hemSelected && hemActive
      ? `<rect x="${x + 4}" y="${y + 4}" width="${drawW - 8}" height="${drawH - 8}" fill="none" stroke="rgba(15,23,42,0.42)" stroke-width="1.2" stroke-dasharray="5 3"/>`
      : '';

    const wText = state.unit === 'metric' ? `${q.w.toFixed(2)} m` : `${(q.w * FT_PER_M).toFixed(1)} ft`;
    const hText = state.unit === 'metric' ? `${q.h.toFixed(2)} m` : `${(q.h * FT_PER_M).toFixed(1)} ft`;

    svg.innerHTML = `
      <defs>
        <linearGradient id="gradPromo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fde047"/>
          <stop offset="100%" stop-color="#eab308"/>
        </linearGradient>
        <linearGradient id="gradCorp" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#1d4ed8"/>
        </linearGradient>
        <filter id="drop" x="-10%" y="-10%" width="120%" height="125%">
          <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#0f172a" flood-opacity="0.14"/>
        </filter>
      </defs>

      <!-- Banner Body -->
      <g filter="url(#drop)">
        <rect x="${x}" y="${y}" width="${drawW}" height="${drawH}" rx="2" fill="${bgFill}" stroke="#cbd5e1" stroke-width="1"/>
        ${innerArt}
        ${hemOverlay}
        ${poleOverlay}
        ${eyeletsOverlay}
      </g>

      <!-- Top Width Dimension Line -->
      <line x1="${x}" y1="${y - 20}" x2="${x + drawW}" y2="${y - 20}" stroke="#475569" stroke-width="1.4"/>
      <line x1="${x}" y1="${y - 26}" x2="${x}" y2="${y - 14}" stroke="#475569" stroke-width="1.4"/>
      <line x1="${x + drawW}" y1="${y - 26}" x2="${x + drawW}" y2="${y - 14}" stroke="#475569" stroke-width="1.4"/>
      <rect x="${x + drawW / 2 - 42}" y="${y - 31}" width="84" height="20" rx="4" fill="#ffffff" stroke="#e2e8f0"/>
      <text x="${x + drawW / 2}" y="${y - 17}" text-anchor="middle" fill="#1e293b" font-family="Inter,sans-serif" font-weight="700" font-size="11.5">${wText}</text>

      <!-- Right Height Dimension Line -->
      <line x1="${x + drawW + 22}" y1="${y}" x2="${x + drawW + 22}" y2="${y + drawH}" stroke="#475569" stroke-width="1.4"/>
      <line x1="${x + drawW + 16}" y1="${y}" x2="${x + drawW + 28}" y2="${y}" stroke="#475569" stroke-width="1.4"/>
      <line x1="${x + drawW + 16}" y1="${y + drawH}" x2="${x + drawW + 28}" y2="${y + drawH}" stroke="#475569" stroke-width="1.4"/>
      <rect x="${x + drawW + 30}" y="${y + drawH / 2 - 10}" width="58" height="20" rx="4" fill="#ffffff" stroke="#e2e8f0"/>
      <text x="${x + drawW + 59}" y="${y + drawH / 2 + 4}" text-anchor="middle" fill="#1e293b" font-family="Inter,sans-serif" font-weight="700" font-size="11.5">${hText}</text>

      <!-- Bottom Finishing Tags -->
      <text x="320" y="392" text-anchor="middle" fill="#64748b" font-family="Inter,sans-serif" font-weight="600" font-size="11.5">
        ${escapeHtml(q.mat.name)} &middot; ${q.sides === 2 ? 'Double-Sided' : 'Single-Sided'} &middot; Area ${q.areaSqm.toFixed(2)} m\u00b2
      </text>
    `;

    $('previewMeta').textContent = `${wText} \u00d7 ${hText} \u00b7 ${q.sides} Side${q.sides > 1 ? 's' : ''}`;
  }

  function recalcAndRender() {
    const dimsValid = validateDimensions();
    const q = computeQuote();

    // Update specs & notices
    $('crumbMaterial').textContent = q.mat.name;
    $('productTitle').textContent = q.mat.name;
    const bullets = q.mat.spec.split('\u00b7').map((s) => s.trim()).filter(Boolean);
    bullets.push(`Admin rate: ${fmtMoney(q.mat.ratePerSqm)} / m\u00b2 (${fmtMoney(q.mat.ratePerSqm / SQFT_PER_SQM)} / ft\u00b2)`);
    bullets.push(`Min/Max bounds: ${config.limits.minW}–${config.limits.maxW}m W \u00d7 ${config.limits.minH}–${config.limits.maxH}m H`);
    $('materialSpecsList').innerHTML = bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('');

    const doubleMat = config.materials.find((m) => m.allowDoubleSided && m.active);
    $('materialNoticeText').textContent = q.mat.allowDoubleSided
      ? `${q.mat.name} supports full double-sided blockout printing (+${config.limits.doublePct}%).`
      : `Double-sided banners are available on ${doubleMat ? doubleMat.name : '18oz Heavy-Duty Blockout Vinyl'}.`;

    // Update signature grey calculation box
    if (state.unit === 'metric') {
      $('calcLinePrimary').textContent = `${q.w.toFixed(2)} m \u00d7 ${q.h.toFixed(2)} m = ${q.areaSqm.toFixed(2)} m\u00b2 (Perimeter ${q.perimeterM.toFixed(2)} m)`;
      $('calcLineRate').textContent = `${fmtMoney(q.mat.ratePerSqm)} / m\u00b2 \u00b7 Material Base: ${fmtMoney(q.materialBase)}`;
    } else {
      const wFt = q.w * FT_PER_M;
      const hFt = q.h * FT_PER_M;
      const sqft = q.areaSqm * SQFT_PER_SQM;
      $('calcLinePrimary').textContent = `${wFt.toFixed(1)} ft \u00d7 ${hFt.toFixed(1)} ft = ${sqft.toFixed(1)} ft\u00b2 (${q.areaSqm.toFixed(2)} m\u00b2)`;
      $('calcLineRate').textContent = `${fmtMoney(q.mat.ratePerSqm)} / m\u00b2 (${fmtMoney(q.mat.ratePerSqm / SQFT_PER_SQM)}/ft\u00b2) \u00b7 Material Base: ${fmtMoney(q.materialBase)}`;
    }

    // Oversize recommendation note
    const overEl = $('oversizeNote');
    if (q.areaSqm >= config.limits.oversizeAreaSqm) {
      overEl.textContent = `* Reinforced webbing & perimeter support recommended for oversized banners above ${config.limits.oversizeAreaSqm} m\u00b2 (${q.areaSqm.toFixed(2)} m\u00b2 selected).`;
      overEl.classList.remove('hidden');
    } else {
      overEl.classList.add('hidden');
    }

    // Breakdown rows
    const rows = [
      `<div class="bk-row"><span>Material (${q.areaSqm.toFixed(2)} m\u00b2 &times; ${fmtMoney(q.mat.ratePerSqm)}/m\u00b2)</span><strong>${fmtMoney(q.materialBase)}</strong></div>`
    ];
    if (q.doubleSurcharge > 0) {
      rows.push(`<div class="bk-row"><span>Double-Sided Blockout (+${config.limits.doublePct}%)</span><strong>+${fmtMoney(q.doubleSurcharge)}</strong></div>`);
    }
    for (const f of q.finishingItems) {
      rows.push(`<div class="bk-row"><span>${escapeHtml(f.group)}: ${escapeHtml(f.label)}</span><strong>${f.cost > 0 ? '+' + fmtMoney(f.cost) : 'Free'}</strong></div>`);
    }
    if (q.minFloorApplied) {
      rows.push(`<div class="bk-row"><span>Minimum Order Floor Applied</span><strong>${fmtMoney(config.limits.minOrderFloor)}</strong></div>`);
    }
    if (q.qty > 1) {
      rows.push(`<div class="bk-row"><span>Quantity Multiplier (&times;${q.qty})</span><strong>${fmtMoney(q.lineSubtotal)}</strong></div>`);
    }
    if (q.rushCost > 0) {
      rows.push(`<div class="bk-row"><span>Same-Day Rush Turnaround</span><strong>+${fmtMoney(q.rushCost)}</strong></div>`);
    }
    $('priceBreakdown').innerHTML = rows.join('');

    $('lineItemPrice').textContent = fmtMoney(q.lineSubtotal);
    $('subtotalValue').textContent = fmtMoney(q.lineSubtotal);
    $('totalValue').textContent = fmtMoney(q.grandTotal);

    const fileInvalid = state.artworkFile && !state.artworkFile.valid;
    $('addToCartBtn').disabled = !dimsValid || Boolean(fileInvalid);

    renderBannerSvg(q);
  }

  // Artwork file validation (extension + max MB from Admin rules)
  function validateAndApplyArtwork(fileObj, dataUrl = null) {
    const allowed = config.upload.allowedExts.map((x) => x.toLowerCase().trim());
    const maxMb = Number(config.upload.maxMb);
    const name = fileObj.name || 'artwork.pdf';
    const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
    const sizeMb = fileObj.size / (1024 * 1024);

    let valid = true;
    let message = `Verified: ${name} (${sizeMb.toFixed(2)} MB) \u2014 Ready for pre-press check.`;

    if (!allowed.includes(ext)) {
      valid = false;
      message = `Blocked format ".${ext || 'unknown'}". Allowed formats: ${allowed.map((x) => x.toUpperCase()).join(', ')}.`;
    } else if (sizeMb > maxMb) {
      valid = false;
      message = `File too large (${sizeMb.toFixed(1)} MB). Max allowed size in Admin settings is ${maxMb} MB.`;
    }

    state.artworkFile = { name, sizeMb, ext, valid, message, dataUrl };
    const statusBox = $('fileStatusBox');
    statusBox.className = `file-status ${valid ? 'ok' : 'err'}`;
    statusBox.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button type="button" class="link-btn" id="clearFileBtn">Clear</button>
    `;
    statusBox.classList.remove('hidden');

    $('clearFileBtn').addEventListener('click', () => {
      state.artworkFile = null;
      statusBox.classList.add('hidden');
      $('artworkFile').value = '';
      $('thumbUploaded').disabled = true;
      if (state.sampleTheme === 'uploaded') state.sampleTheme = 'promo';
      updateThumbButtons();
      recalcAndRender();
    });

    if (valid && dataUrl) {
      $('thumbUploaded').disabled = false;
      state.sampleTheme = 'uploaded';
      updateThumbButtons();
    }
    recalcAndRender();
  }

  function updateThumbButtons() {
    document.querySelectorAll('.thumb-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.sample === state.sampleTheme);
    });
  }

  // ======================== ADMIN RENDER & BINDINGS ========================
  function renderAdminPanel() {
    const activeMats = config.materials.filter((m) => m.active).length;
    const activeFin = config.finishing.filter((f) => f.active && f.surcharge > 0).length;
    $('kpiMaterials').textContent = String(activeMats);
    $('kpiFinishing').textContent = String(activeFin);
    $('kpiLimits').textContent = `${config.limits.minW}–${config.limits.maxW}m \u00d7 ${config.limits.minH}–${config.limits.maxH}m`;
    $('kpiUpload').textContent = `${config.upload.maxMb} MB`;

    // Materials table
    $('adminMaterialsBody').innerHTML = config.materials
      .map(
        (m, idx) => `
      <tr>
        <td><input type="text" value="${escapeHtml(m.name)}" data-m="${idx}" data-k="name" /></td>
        <td><input type="text" value="${escapeHtml(m.spec)}" data-m="${idx}" data-k="spec" /></td>
        <td style="width:110px;"><input type="number" step="0.5" min="1" value="${m.ratePerSqm}" data-m="${idx}" data-k="ratePerSqm" /></td>
        <td style="width:95px;text-align:center;"><input type="checkbox" ${m.allowDoubleSided ? 'checked' : ''} data-m="${idx}" data-k="allowDoubleSided" /></td>
        <td style="width:70px;text-align:center;"><input type="checkbox" ${m.active ? 'checked' : ''} data-m="${idx}" data-k="active" /></td>
        <td style="width:80px;"><button type="button" class="btn-del" data-del-mat="${idx}">Delete</button></td>
      </tr>`
      )
      .join('');

    document.querySelectorAll('#adminMaterialsBody input').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.m);
        const k = e.target.dataset.k;
        if (k === 'ratePerSqm') {
          config.materials[idx][k] = Math.max(0.5, parseFloat(e.target.value) || 1);
        } else if (k === 'allowDoubleSided' || k === 'active') {
          config.materials[idx][k] = e.target.checked;
        } else {
          config.materials[idx][k] = e.target.value;
        }
        saveConfig();
        renderAdminPanel();
        showToast('Material table updated & synced to Storefront');
      });
    });

    document.querySelectorAll('[data-del-mat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (config.materials.length <= 1) return showToast('At least 1 active material is required.');
        config.materials.splice(Number(btn.dataset.delMat), 1);
        saveConfig();
        renderAdminPanel();
        showToast('Material removed');
      });
    });

    // Finishing table
    $('adminFinishingBody').innerHTML = config.finishing
      .map(
        (f, idx) => `
      <tr>
        <td style="width:155px;">
          <select data-f="${idx}" data-k="group">
            <option value="hem" ${f.group === 'hem' ? 'selected' : ''}>Hemmed Edges</option>
            <option value="pole_pocket" ${f.group === 'pole_pocket' ? 'selected' : ''}>Pole Pockets</option>
            <option value="eyelets" ${f.group === 'eyelets' ? 'selected' : ''}>Eyelets / Grommets</option>
          </select>
        </td>
        <td><input type="text" value="${escapeHtml(f.label)}" data-f="${idx}" data-k="label" /></td>
        <td style="width:145px;">
          <select data-f="${idx}" data-k="mode">
            <option value="flat" ${f.mode === 'flat' ? 'selected' : ''}>Flat Fee ($)</option>
            <option value="per_perimeter_m" ${f.mode === 'per_perimeter_m' ? 'selected' : ''}>Per Perimeter m</option>
            <option value="per_sqm" ${f.mode === 'per_sqm' ? 'selected' : ''}>Per m\u00b2</option>
          </select>
        </td>
        <td style="width:105px;"><input type="number" step="0.5" min="0" value="${f.surcharge}" data-f="${idx}" data-k="surcharge" /></td>
        <td style="width:75px;text-align:center;"><input type="checkbox" ${f.active ? 'checked' : ''} data-f="${idx}" data-k="active" /></td>
        <td style="width:80px;"><button type="button" class="btn-del" data-del-fin="${idx}">Delete</button></td>
      </tr>`
      )
      .join('');

    document.querySelectorAll('#adminFinishingBody input, #adminFinishingBody select').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.f);
        const k = e.target.dataset.k;
        if (k === 'surcharge') {
          config.finishing[idx][k] = Math.max(0, parseFloat(e.target.value) || 0);
        } else if (k === 'active') {
          config.finishing[idx][k] = e.target.checked;
        } else {
          config.finishing[idx][k] = e.target.value;
        }
        saveConfig();
        renderAdminPanel();
        showToast('Finishing rule updated & synced to Storefront');
      });
    });

    document.querySelectorAll('[data-del-fin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        config.finishing.splice(Number(btn.dataset.delFin), 1);
        saveConfig();
        renderAdminPanel();
        showToast('Finishing option removed');
      });
    });

    // Limits & upload forms
    $('cfgMinW').value = config.limits.minW;
    $('cfgMaxW').value = config.limits.maxW;
    $('cfgMinH').value = config.limits.minH;
    $('cfgMaxH').value = config.limits.maxH;
    $('cfgMinPrice').value = config.limits.minOrderFloor;
    $('cfgOversizeArea').value = config.limits.oversizeAreaSqm;
    $('cfgRushFee').value = config.limits.rushFee;
    $('cfgDoublePct').value = config.limits.doublePct;
    $('cfgMaxMb').value = config.upload.maxMb;
    $('cfgAllowedExts').value = config.upload.allowedExts.join(', ');
  }

  // Cart rendering
  function renderCart() {
    $('cartCount').textContent = String(state.cart.length);
    const list = $('cartItemsList');
    if (!state.cart.length) {
      list.innerHTML = `<p class="muted-xs">Your cart is empty. Configure a custom banner and click Add to Cart.</p>`;
      $('cartGrandTotal').textContent = '$0.00';
      return;
    }
    let total = 0;
    list.innerHTML = state.cart
      .map((item, i) => {
        total += item.grandTotal;
        return `
          <div class="cart-item">
            <div class="cart-item-top">
              <span>${escapeHtml(item.jobName)}</span>
              <strong>${fmtMoney(item.grandTotal)}</strong>
            </div>
            <div class="muted-xs">${escapeHtml(item.matName)} &middot; ${item.w.toFixed(2)}m &times; ${item.h.toFixed(2)}m (${item.areaSqm.toFixed(2)} m\u00b2) &middot; Qty ${item.qty}</div>
            <div class="muted-xs">${escapeHtml(item.finishingSummary)} &middot; ${item.turnaround === 'rush' ? 'Same-Day Rush' : 'Next Day'}</div>
            <div class="mt-6"><button type="button" class="link-btn" data-rm-cart="${i}">Remove</button></div>
          </div>
        `;
      })
      .join('');
    $('cartGrandTotal').textContent = fmtMoney(total);
    list.querySelectorAll('[data-rm-cart]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.cart.splice(Number(btn.dataset.rmCart), 1);
        renderCart();
      });
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ======================== EVENT LISTENERS ========================
  document.querySelectorAll('.mode-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  $('jumpAdminBtn').addEventListener('click', () => switchView('admin'));
  $('backToStoreBtn').addEventListener('click', () => switchView('storefront'));

  document.querySelectorAll('.unit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.unit = btn.dataset.unit;
      document.querySelectorAll('.unit-btn').forEach((b) => b.classList.toggle('active', b === btn));
      syncDimInputsFromState();
      recalcAndRender();
    });
  });

  $('widthInput').addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    state.widthM = state.unit === 'metric' ? val : val / FT_PER_M;
    recalcAndRender();
  });

  $('heightInput').addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    state.heightM = state.unit === 'metric' ? val : val / FT_PER_M;
    recalcAndRender();
  });

  $('sidesSelect').addEventListener('change', (e) => {
    state.sides = parseInt(e.target.value, 10) || 1;
    recalcAndRender();
  });

  $('materialSelect').addEventListener('change', (e) => {
    state.materialId = e.target.value;
    recalcAndRender();
  });

  document.querySelectorAll('.thumb-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      state.sampleTheme = btn.dataset.sample;
      updateThumbButtons();
      recalcAndRender();
    });
  });

  document.querySelectorAll('[data-artmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.artworkMode = btn.dataset.artmode;
      document.querySelectorAll('[data-artmode]').forEach((b) => b.classList.toggle('active', b === btn));
      $('artUploadPane').classList.toggle('hidden', state.artworkMode !== 'upload');
      $('artGuidelinesPane').classList.toggle('hidden', state.artworkMode !== 'guidelines');
    });
  });

  // Real File Upload & Drag/Drop
  $('artworkFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (f.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => validateAndApplyArtwork(f, reader.result);
      reader.readAsDataURL(f);
    } else {
      validateAndApplyArtwork(f, null);
    }
  });

  const dz = $('artworkDropzone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) validateAndApplyArtwork(f, null);
  });

  // Built-in quick validation demo buttons
  $('simValidFileBtn').addEventListener('click', () => {
    validateAndApplyArtwork({ name: 'Storefront_GrandOpening_CMYK.pdf', size: 8.4 * 1024 * 1024 });
  });
  $('simOversizeBtn').addEventListener('click', () => {
    validateAndApplyArtwork({ name: 'UltraHD_Billboard_Raw.pdf', size: 42.5 * 1024 * 1024 });
  });
  $('simBadTypeBtn').addEventListener('click', () => {
    validateAndApplyArtwork({ name: 'suspicious_installer.exe', size: 1.2 * 1024 * 1024 });
  });

  // Qty, Turnaround, Shipping
  $('qtyMinus').addEventListener('click', () => {
    state.qty = Math.max(1, (parseInt($('qtyInput').value, 10) || 1) - 1);
    $('qtyInput').value = state.qty;
    recalcAndRender();
  });
  $('qtyPlus').addEventListener('click', () => {
    state.qty = Math.min(500, (parseInt($('qtyInput').value, 10) || 1) + 1);
    $('qtyInput').value = state.qty;
    recalcAndRender();
  });
  $('qtyInput').addEventListener('input', (e) => {
    state.qty = Math.max(1, parseInt(e.target.value, 10) || 1);
    recalcAndRender();
  });
  document.querySelectorAll('input[name="turnaround"]').forEach((r) => {
    r.addEventListener('change', (e) => {
      state.turnaround = e.target.value;
      recalcAndRender();
    });
  });
  document.querySelectorAll('input[name="shipping"]').forEach((r) => {
    r.addEventListener('change', (e) => {
      state.shipping = e.target.value;
    });
  });

  $('addToCartBtn').addEventListener('click', () => {
    const jobName = $('jobNameInput').value.trim();
    if (!jobName) {
      $('jobNameInput').focus();
      return showToast('Please enter a Job Name or PO# first.');
    }
    const q = computeQuote();
    state.cart.push({
      jobName,
      matName: q.mat.name,
      w: q.w,
      h: q.h,
      areaSqm: q.areaSqm,
      qty: q.qty,
      turnaround: state.turnaround,
      finishingSummary: q.finishingItems.map((f) => f.label).join(', '),
      grandTotal: q.grandTotal
    });
    renderCart();
    $('cartDrawer').classList.remove('hidden');
    showToast(`Added "${jobName}" (${fmtMoney(q.grandTotal)}) to cart!`);
  });

  $('resetConfigBtn').addEventListener('click', () => {
    state.widthM = 3.0;
    state.heightM = 1.5;
    state.sides = 1;
    state.qty = 1;
    state.turnaround = 'standard';
    state.artworkFile = null;
    $('fileStatusBox').classList.add('hidden');
    $('qtyInput').value = '1';
    renderStorefrontControls();
    recalcAndRender();
  });

  $('cartOpenBtn').addEventListener('click', () => { renderCart(); $('cartDrawer').classList.remove('hidden'); });
  $('cartCloseBtn').addEventListener('click', () => $('cartDrawer').classList.add('hidden'));
  $('checkoutDemoBtn').addEventListener('click', () => {
    showToast('Demo checkout submitted! Server-side PHP API recomputes & logs order to MySQL.');
  });

  // Admin add/save buttons
  $('addMaterialBtn').addEventListener('click', () => {
    config.materials.push({
      id: 'mat-' + Date.now(),
      name: '15oz Backlit Translucent Vinyl',
      spec: '15oz backlit light-box vinyl · Vivid illuminated night signage',
      ratePerSqm: 26.00,
      allowDoubleSided: false,
      active: true
    });
    saveConfig();
    renderAdminPanel();
    showToast('New material added!');
  });

  $('addFinishingBtn').addEventListener('click', () => {
    config.finishing.push({
      id: 'fin-' + Date.now(),
      group: 'eyelets',
      label: 'Heavy Nickel Eyelets Every 30 cm',
      mode: 'per_perimeter_m',
      surcharge: 2.00,
      active: true
    });
    saveConfig();
    renderAdminPanel();
    showToast('New finishing option added!');
  });

  $('saveLimitsBtn').addEventListener('click', () => {
    config.limits.minW = Math.max(0.1, parseFloat($('cfgMinW').value) || 0.5);
    config.limits.maxW = Math.max(config.limits.minW, parseFloat($('cfgMaxW').value) || 15);
    config.limits.minH = Math.max(0.1, parseFloat($('cfgMinH').value) || 0.5);
    config.limits.maxH = Math.max(config.limits.minH, parseFloat($('cfgMaxH').value) || 5);
    config.limits.minOrderFloor = Math.max(0, parseFloat($('cfgMinPrice').value) || 0);
    config.limits.oversizeAreaSqm = Math.max(1, parseFloat($('cfgOversizeArea').value) || 9);
    config.limits.rushFee = Math.max(0, parseFloat($('cfgRushFee').value) || 0);
    config.limits.doublePct = Math.max(0, parseFloat($('cfgDoublePct').value) || 65);
    saveConfig();
    renderAdminPanel();
    showToast('Dimension & pricing limits saved and synced!');
  });

  $('saveUploadRulesBtn').addEventListener('click', () => {
    config.upload.maxMb = Math.max(1, parseFloat($('cfgMaxMb').value) || 25);
    config.upload.allowedExts = $('cfgAllowedExts').value
      .split(',')
      .map((s) => s.trim().replace(/^\./, '').toLowerCase())
      .filter(Boolean);
    saveConfig();
    renderAdminPanel();
    showToast('Artwork upload validation rules saved!');
  });

  $('resetDefaultsBtn').addEventListener('click', () => {
    config = clone(DEFAULT_CONFIG);
    saveConfig();
    renderAdminPanel();
    showToast('Restored factory default pricing tables.');
  });

  // ======================== INIT & QUERY PARAMS FOR DEMO/QA ========================
  const params = new URLSearchParams(window.location.search);
  if (params.get('capture') === '1') {
    document.body.classList.add('capture-mode');
  }

  // Always start clean from defaults during explicit demo presets so captures are reproducible
  if (params.has('demo')) {
    config = clone(DEFAULT_CONFIG);
  }

  const demo = params.get('demo');
  if (demo === '1') {
    state.widthM = 3.0;
    state.heightM = 1.5;
    state.materialId = 'vinyl-13oz';
    renderStorefrontControls();
    validateAndApplyArtwork({ name: 'Storefront_GrandOpening_CMYK.pdf', size: 8.4 * 1024 * 1024 });
  } else if (demo === '2') {
    state.widthM = 5.0;
    state.heightM = 2.5;
    state.materialId = 'vinyl-18oz';
    state.sides = 2;
    state.finishingSel.hem = 'hem-webbing';
    state.finishingSel.pole_pocket = 'pole-tb';
    state.finishingSel.eyelets = 'eye-50';
    state.sampleTheme = 'corporate';
    state.turnaround = 'rush';
    state.qty = 2;
    renderStorefrontControls();
    $('sidesSelect').value = '2';
    $('qtyInput').value = '2';
    document.querySelector('input[name="turnaround"][value="rush"]').checked = true;
    updateThumbButtons();
    recalcAndRender();
  } else if (demo === '3') {
    state.widthM = 18.0;
    state.heightM = 1.5;
    state.materialId = 'vinyl-13oz';
    renderStorefrontControls();
    validateAndApplyArtwork({ name: 'UltraHD_Billboard_Raw.pdf', size: 42.5 * 1024 * 1024 });
  } else if (demo === '4') {
    config.materials[0].ratePerSqm = 19.00;
    state.widthM = 3.0;
    state.heightM = 1.5;
    state.materialId = 'vinyl-13oz';
    renderStorefrontControls();
    recalcAndRender();
    showToast('Admin rate synced: 13oz Matte Scrim Vinyl \u2192 $19.00/m\u00b2');
  } else {
    renderStorefrontControls();
    recalcAndRender();
  }

  const initialView = params.get('view');
  if (initialView === 'admin' || initialView === 'backend') {
    switchView(initialView);
  }
})();
