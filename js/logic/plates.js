export const DEFAULT_PLATES = [
  { weight: 25, pairs: 8, color: '#dc2626', height: 150, width: 22, label: '25' },
  { weight: 20, pairs: 2, color: '#2563eb', height: 150, width: 19, label: '20' },
  { weight: 15, pairs: 2, color: '#eab308', height: 132, width: 17, label: '15' },
  { weight: 10, pairs: 2, color: '#16a34a', height: 114, width: 15, label: '10' },
  { weight: 5,  pairs: 2, color: '#f8fafc', height: 92,  width: 13, label: '5' },
  { weight: 2.5, pairs: 2, color: '#1e293b', height: 76, width: 11, label: '2.5' },
  { weight: 1.25, pairs: 2, color: '#94a3b8', height: 62, width: 10, label: '1.25' },
  { weight: 0.5, pairs: 0, color: '#cbd5e1', height: 52, width: 8, label: '0.5' }
];

export function getContrastTextColor(hex) {
  const clean = String(hex || '#334155').replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#0f172a' : '#ffffff';
}

function fmtDaNum(val) {
  return String(val).replace('.', ',');
}

export function calculatePlateLoad(targetWeight, settings) {
  const barWeight = Number(settings?.barWeight ?? 20);
  const collarWeight = settings?.useCollars ? Number(settings?.collarWeight ?? 2.5) * 2 : 0;

  if (!targetWeight || targetWeight < barWeight) {
    return {
      valid: false,
      underBar: true,
      barWeight,
      collarWeightPerSide: 0,
      perSide: [],
      counts: [],
      groupedText: 'Under stangens vægt',
      remainder: 0
    };
  }

  let effectiveUseCollars = Boolean(settings?.useCollars);
  let remainingTotal = targetWeight - (barWeight + (effectiveUseCollars ? collarWeight : 0));

  if (remainingTotal < 0 && targetWeight >= barWeight) {
    effectiveUseCollars = false;
    remainingTotal = targetWeight - barWeight;
  }

  let sideWeight = Math.round((remainingTotal / 2) * 100) / 100;
  const availablePlates = (settings?.plates || DEFAULT_PLATES).filter(p => p.pairs > 0);

  const perSide = [];
  for (const plate of availablePlates) {
    let pairsLeft = plate.pairs;
    while (sideWeight >= plate.weight - 0.001 && pairsLeft > 0) {
      perSide.push(plate);
      sideWeight = Math.round((sideWeight - plate.weight) * 100) / 100;
      pairsLeft--;
    }
  }

  const counts = [];
  for (const p of perSide) {
    const last = counts[counts.length - 1];
    if (last && last.weight === p.weight) last.count++;
    else counts.push({ weight: p.weight, count: 1 });
  }

  const collarPerSide = effectiveUseCollars ? Number(settings?.collarWeight ?? 2.5) : 0;
  const parts = counts.map(c => (c.count > 1 ? `${c.count}×${fmtDaNum(c.weight)}` : `${fmtDaNum(c.weight)}`));
  if (collarPerSide > 0) {
    parts.push(`lås (${fmtDaNum(collarPerSide)} kg)`);
  }
  const groupedText = parts.length > 0 ? parts.join(' + ') : `Kun tom stang (${fmtDaNum(barWeight)} kg)`;

  return {
    valid: sideWeight === 0,
    underBar: false,
    barWeight,
    collarWeightPerSide: collarPerSide,
    perSide,
    counts,
    groupedText,
    remainder: sideWeight * 2
  };
}

/**
 * Formaterer skive-opskriften med store, tydelige skivetal,
 * mens "(2,5 kg)" efter lås og "(pr. side)" står diskret med småt.
 */
export function formatPlateLoadHtml(loadResult, { showPerSide = true } = {}) {
  if (!loadResult || loadResult.underBar) {
    return `<span class="plate-empty-msg">Under stangens vægt</span>`;
  }

  const items = [];
  for (const c of (loadResult.counts || [])) {
    const wStr = fmtDaNum(c.weight);
    if (c.count > 1) {
      items.push(`<span class="plate-token"><span class="plate-mult">${c.count}×</span><span class="plate-num">${wStr}</span></span>`);
    } else {
      items.push(`<span class="plate-token"><span class="plate-num">${wStr}</span></span>`);
    }
  }

  if (loadResult.collarWeightPerSide > 0) {
    const cStr = fmtDaNum(loadResult.collarWeightPerSide);
    if (items.length === 0) {
      items.push(`<span class="plate-collar-group">Kun stang + lås <small class="plate-collar-sub">(${cStr} kg)</small></span>`);
    } else {
      items.push(`<span class="plate-collar-group"><span class="plate-collar-word">lås</span> <small class="plate-collar-sub">(${cStr} kg)</small></span>`);
    }
  } else if (items.length === 0) {
    return `<span class="plate-empty-msg">Kun tom stang <small class="plate-collar-sub">(${fmtDaNum(loadResult.barWeight)} kg)</small></span>`;
  }

  const formulaHtml = items.join('<span class="plate-plus">+</span>');
  const perSideHtml = showPerSide ? `<small class="plate-perside-sub">(pr. side)</small>` : '';
  return `${formulaHtml} ${perSideHtml}`;
}

export function renderBarbellSVG(loadResult, compact = false) {
  const height = compact ? 130 : 220;
  const centerY = height / 2;
  const scale = compact ? 0.65 : 1.04;

  let x = 70;
  let platesSvg = `<rect x="${x - 10}" y="${centerY - 22 * scale}" width="10" height="${44 * scale}" rx="2" fill="#64748b" />`;

  for (const plate of loadResult.perSide) {
    const pw = Math.max(14, (plate.width || 16) * (compact ? 0.95 : 1.45));
    const ph = (plate.height || 100) * scale;
    const py = centerY - ph / 2;
    const textColor = getContrastTextColor(plate.color);
    const stroke = textColor === '#0f172a' ? '#475569' : 'rgba(15,23,42,0.55)';
    const label = fmtDaNum(plate.label ?? plate.weight);
    platesSvg += `
      <g>
        <rect x="${x}" y="${py}" width="${pw}" height="${ph}" rx="4" fill="${plate.color}" stroke="${stroke}" stroke-width="1.5" />
        <text x="${x + pw / 2}" y="${centerY + 4}" text-anchor="middle" fill="${textColor}" font-size="${compact ? 10 : 13}" font-weight="900" font-family="system-ui, sans-serif">${label}</text>
      </g>
    `;
    x += pw + 3;
  }

  if (loadResult.collarWeightPerSide > 0) {
    const cw = compact ? 18 : 28;
    const ch = 54 * scale;
    platesSvg += `
      <g>
        <rect x="${x}" y="${centerY - ch / 2}" width="${cw}" height="${ch}" rx="3" fill="#475569" stroke="#0f172a" stroke-width="1.5" />
        <rect x="${x + cw / 2 - 2}" y="${centerY - ch / 2 - 12 * scale}" width="4" height="${12 * scale}" rx="2" fill="#94a3b8" />
        <text x="${x + cw / 2}" y="${centerY + 4}" text-anchor="middle" fill="#f8fafc" font-size="${compact ? 9 : 11}" font-weight="800">LÅS</text>
      </g>
    `;
    x += cw + 4;
  }

  const totalWidth = Math.max(compact ? 280 : 440, x + 55);

  return `
    <svg viewBox="0 0 ${totalWidth} ${height}" class="barbell-svg" role="img" aria-label="Visuel stang-loading">
      <rect x="10" y="${centerY - 7 * scale}" width="60" height="${14 * scale}" rx="2" fill="#94a3b8" />
      <rect x="70" y="${centerY - 12 * scale}" width="${totalWidth - 85}" height="${24 * scale}" rx="3" fill="#cbd5e1" stroke="#64748b" stroke-width="1" />
      ${platesSvg}
    </svg>
  `;
}
