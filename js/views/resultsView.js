import {
  computeLifterStats,
  FORMULAS,
  AGE_CORRECTION_MODES,
  formatSexShort,
  getConfiguredDivisions
} from '../logic/formulas.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getDefaultResultsConfig() {
  return {
    discipline: 'all',          // 'all' (3-kamp) | 'SQ' | 'BP' | 'DL'
    groupBy: 'overall',         // 'overall' | 'sex' | 'weightclass' | 'division'
    sortBy: 'selected',         // 'selected' | 'dots' | 'total'
    sexFilter: 'ALL',           // 'ALL' | 'F' | 'M' | 'Mx'
    showAllAttempts: false,     // false = kun bedste løft, true = alle forsøg
    showPodium: true,           // Top-3 podiekort
    showDivisionCol: false,     // Fra som standard i tabellen (vises altid når opdelt på Kategori)
    showWeightClassCol: false,  // Fra som standard i tabellen (vises altid når opdelt på Vægtklasse)
    showRecords: true,          // Markér skolerekorder med 🏅
    showLiftPoints: true,       // Vis DOTS/point i parentes efter hvert enkeltløft
    useForecast: false          // false = kun godkendte løft, true = inkl. forventede/planlagte løft
  };
}

const DISC_NAMES = {
  all: 'Samlet 3-kamp',
  SQ: 'Squat',
  BP: 'Bænkpres',
  DL: 'Dødløft'
};

export function renderResultsView(container, store, options = {}) {
  const { embeddedOnProjector = false, isExternalScreen = false } = options;
  const isProjectorView = Boolean(embeddedOnProjector || isExternalScreen);
  const s = store.state;
  const cfg = { ...getDefaultResultsConfig(), ...(s.resultsConfig || {}) };
  const discMode = ['all', 'SQ', 'BP', 'DL'].includes(cfg.discipline) ? cfg.discipline : 'all';

  const activeFormulaKey = s.settings.formula || 'dots';
  const activeFormulaObj = FORMULAS[activeFormulaKey] || FORMULAS.dots;
  const activeFormulaShort = activeFormulaObj.shortName || activeFormulaObj.name.split(' ')[0] || 'Points';
  const isSelectedFormulaDots = activeFormulaKey === 'dots';
  const ageMode = s.settings.ageCorrection || 'none';

  const effectiveSortBy = (cfg.sortBy === 'dots' && isSelectedFormulaDots) ? 'selected' : cfg.sortBy;

  const showBW = Boolean(s.settings.showBodyweightOnPublic);
  const isProjectorShowingResults = s.projectorMode === 'results';

  // Sammenlign mod alle gemte stævner (inkl. nuværende) og gem alle rekordholdere så delte rekorder vises tydeligt
  const allStoredMeets = Object.values(store.multi?.meets || {}).filter(Boolean);
  const otherMeets = allStoredMeets.filter(m => m.id !== s.id);
  const benchmarkMeets = allStoredMeets.length > 0 ? allStoredMeets : [s];
  const makeSlot = () => ({ kg: 0, kgHolders: [], pts: 0, ptsHolders: [] });
  const archiveBenchmarks = {
    SQ: { F: makeSlot(), M: makeSlot(), Mx: makeSlot() },
    BP: { F: makeSlot(), M: makeSlot(), Mx: makeSlot() },
    DL: { F: makeSlot(), M: makeSlot(), Mx: makeSlot() },
    all: { F: makeSlot(), M: makeSlot(), Mx: makeSlot() }
  };

  const getShortMeetTag = (meet) => {
    const raw = String(meet?.meetName || 'Stævne').trim();
    const m = raw.match(/\b([FE]\d{4})\b/i);
    if (m) return m[1].toUpperCase();
    return raw.replace(/^Styrkeløftstævne\s*/i, '').trim() || raw;
  };

  const recordSlotVal = (slot, val, holder, isKg) => {
    if (!val || val <= 0) return;
    const vKey = isKg ? 'kg' : 'pts';
    const hKey = isKg ? 'kgHolders' : 'ptsHolders';
    if (val > slot[vKey] + 0.0001) {
      slot[vKey] = val;
      slot[hKey] = [holder];
    } else if (Math.abs(val - slot[vKey]) <= 0.0001) {
      const exists = slot[hKey].some(h => h.meetId === holder.meetId && h.lifterId === holder.lifterId);
      if (!exists) slot[hKey].push(holder);
    }
  };

  for (const om of benchmarkMeets) {
    const omShort = getShortMeetTag(om);
    for (const ol of (om.lifters || [])) {
      if (ol.active === false) continue;
      const ost = computeLifterStats(ol, { ...(om.settings || {}), formula: activeFormulaKey });
      const osex = ost.effectiveSex;
      if (!archiveBenchmarks.all[osex]) {
        archiveBenchmarks.all[osex] = makeSlot();
        archiveBenchmarks.SQ[osex] = makeSlot();
        archiveBenchmarks.BP[osex] = makeSlot();
        archiveBenchmarks.DL[osex] = makeSlot();
      }
      const baseHolder = {
        meetId: om.id,
        shortMeet: omShort,
        lifterId: ol.id,
        name: ol.name,
        bw: Number(ol.bw) || 0
      };
      if (!ost.isDisqualified && ost.bestSQ > 0 && ost.bestBP > 0 && ost.bestDL > 0 && ost.total > 0) {
        recordSlotVal(archiveBenchmarks.all[osex], ost.total, baseHolder, true);
        recordSlotVal(archiveBenchmarks.all[osex], ost.points, baseHolder, false);
      }
      if (ost.bestSQ > 0) {
        recordSlotVal(archiveBenchmarks.SQ[osex], ost.bestSQ, baseHolder, true);
        recordSlotVal(archiveBenchmarks.SQ[osex], ost.sqPoints, baseHolder, false);
      }
      if (ost.bestBP > 0) {
        recordSlotVal(archiveBenchmarks.BP[osex], ost.bestBP, baseHolder, true);
        recordSlotVal(archiveBenchmarks.BP[osex], ost.bpPoints, baseHolder, false);
      }
      if (ost.bestDL > 0) {
        recordSlotVal(archiveBenchmarks.DL[osex], ost.bestDL, baseHolder, true);
        recordSlotVal(archiveBenchmarks.DL[osex], ost.dlPoints, baseHolder, false);
      }
    }
  }

  // Tjek om der findes løftere med Mx i stævnet (eller om forceAllMx er slået til)
  const hasAnyMxLifters = Boolean(s.settings.forceAllMx) || s.lifters.some(l => l.sex === 'Mx');

  // Berig alle aktive løftere med stats inkl. enkelt-disciplin tal
  const allItems = s.lifters
    .filter(l => l.active !== false)
    .map(lifter => {
      const stats = computeLifterStats(lifter, s.settings);
      const dispSQ = cfg.useForecast ? stats.fSQ : stats.bestSQ;
      const dispBP = cfg.useForecast ? stats.fBP : stats.bestBP;
      const dispDL = cfg.useForecast ? stats.fDL : stats.bestDL;

      let primaryKg = 0;
      let primarySelectedPts = 0;
      let primaryDotsPts = 0;
      let isBombOutForMode = false;

      if (discMode === 'SQ') {
        primaryKg = dispSQ;
        primarySelectedPts = cfg.useForecast ? stats.fSqPoints : stats.sqPoints;
        primaryDotsPts = cfg.useForecast ? stats.fSqDots : stats.sqDots;
        isBombOutForMode = stats.bombedSQ;
      } else if (discMode === 'BP') {
        primaryKg = dispBP;
        primarySelectedPts = cfg.useForecast ? stats.fBpPoints : stats.bpPoints;
        primaryDotsPts = cfg.useForecast ? stats.fBpDots : stats.bpDots;
        isBombOutForMode = stats.bombedBP;
      } else if (discMode === 'DL') {
        primaryKg = dispDL;
        primarySelectedPts = cfg.useForecast ? stats.fDlPoints : stats.dlPoints;
        primaryDotsPts = cfg.useForecast ? stats.fDlDots : stats.dlDots;
        isBombOutForMode = stats.bombedDL;
      } else {
        const hasPendingSQ = (lifter.sqStatus || []).includes('pending');
        const hasPendingBP = (lifter.bpStatus || []).includes('pending');
        const hasPendingDL = (lifter.dlStatus || []).includes('pending');
        const anyFinishedLift = (lifter.sqStatus || []).some(st => st === 'good' || st === 'bad')
          || (lifter.bpStatus || []).some(st => st === 'good' || st === 'bad')
          || (lifter.dlStatus || []).some(st => st === 'good' || st === 'bad');
        const missingClosedDisc = (dispSQ <= 0 && !hasPendingSQ)
          || (dispBP <= 0 && !hasPendingBP)
          || (dispDL <= 0 && !hasPendingDL);
        const isDNF = !cfg.useForecast && (stats.isDisqualified || (anyFinishedLift && missingClosedDisc));

        if (isDNF) {
          primaryKg = 0;
          primarySelectedPts = 0;
          primaryDotsPts = 0;
          isBombOutForMode = true;
        } else {
          primaryKg = cfg.useForecast ? stats.forecastTotal : stats.total;
          primarySelectedPts = cfg.useForecast ? stats.forecastPoints : stats.points;
          primaryDotsPts = cfg.useForecast ? stats.forecastDotsPoints : stats.dotsPoints;
          isBombOutForMode = stats.isDisqualified;
        }
      }

      const dispSQPts = cfg.useForecast ? stats.fSqPoints : stats.sqPoints;
      const dispBPPts = cfg.useForecast ? stats.fBpPoints : stats.bpPoints;
      const dispDLPts = cfg.useForecast ? stats.fDlPoints : stats.dlPoints;

      return {
        lifter,
        stats,
        dispSQ,
        dispBP,
        dispDL,
        dispSQPts,
        dispBPPts,
        dispDLPts,
        dispKg: primaryKg,
        dispSelectedPts: primarySelectedPts,
        dispDotsPts: primaryDotsPts,
        isDisqMode: isBombOutForMode
      };
    })
    .filter(item => cfg.sexFilter === 'ALL' || item.stats.effectiveSex === cfg.sexFilter);

  const anyOfficialLift = s.lifters.some(l => {
    const st = computeLifterStats(l, s.settings);
    if (discMode === 'SQ') return st.bestSQ > 0;
    if (discMode === 'BP') return st.bestBP > 0;
    if (discMode === 'DL') return st.bestDL > 0;
    return st.total > 0;
  });

  const getPrimaryScore = (item) => {
    if (effectiveSortBy === 'total') return item.dispKg;
    if (effectiveSortBy === 'dots') return item.dispDotsPts;
    return item.dispSelectedPts;
  };

  const compareItems = (a, b) => {
    const aValid = !a.isDisqMode && a.dispKg > 0;
    const bValid = !b.isDisqMode && b.dispKg > 0;
    if (aValid !== bValid) return aValid ? -1 : 1;

    const diff = getPrimaryScore(b) - getPrimaryScore(a);
    if (Math.abs(diff) > 0.0001) return diff;

    if (b.dispKg !== a.dispKg) return b.dispKg - a.dispKg;
    if (b.dispSelectedPts !== a.dispSelectedPts) return b.dispSelectedPts - a.dispSelectedPts;
    const aBw = a.lifter.bw > 0 ? a.lifter.bw : 999;
    const bBw = b.lifter.bw > 0 ? b.lifter.bw : 999;
    if (aBw !== bBw) return aBw - bBw;
    return (Number(a.lifter.lot) || 999) - (Number(b.lifter.lot) || 999);
  };

  // Opbyg sektioner ud fra valgt gruppering: Alle | Køn (inkl. Mx) | Vægtklasse | Kategori (Division)
  const sections = [];
  if (cfg.groupBy === 'sex') {
    const sexBuckets = [
      { code: 'F', title: `Kvinder — ${DISC_NAMES[discMode]}` },
      { code: 'M', title: `Mænd — ${DISC_NAMES[discMode]}` },
      { code: 'Mx', title: `Mx — ${DISC_NAMES[discMode]}` }
    ];
    for (const b of sexBuckets) {
      if (cfg.sexFilter !== 'ALL' && cfg.sexFilter !== b.code) continue;
      const list = allItems.filter(i => i.stats.effectiveSex === b.code).sort(compareItems);
      if (list.length > 0) sections.push({ id: `sex_${b.code}`, title: b.title, items: list });
    }
  } else if (cfg.groupBy === 'weightclass') {
    const map = new Map();
    for (const item of allItems) {
      const wc = item.stats.weightClass;
      if (!map.has(wc)) {
        map.set(wc, { title: `${wc} — ${DISC_NAMES[discMode]}`, order: item.stats.weightClassOrder, items: [] });
      }
      map.get(wc).items.push(item);
    }
    const sortedClasses = Array.from(map.values()).sort((a, b) => a.order - b.order);
    for (const grp of sortedClasses) {
      grp.items.sort(compareItems);
      sections.push({ id: `wc_${grp.title}`, title: grp.title, items: grp.items });
    }
  } else if (cfg.groupBy === 'division') {
    const configuredDivs = getConfiguredDivisions(s.settings);
    const map = new Map();
    for (const item of allItems) {
      const div = item.stats.division || 'Senior';
      if (!map.has(div)) {
        const orderIdx = configuredDivs.indexOf(div);
        map.set(div, { title: `${div} — ${DISC_NAMES[discMode]}`, order: orderIdx >= 0 ? orderIdx : 999, items: [] });
      }
      map.get(div).items.push(item);
    }
    const sortedDivs = Array.from(map.values()).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'da'));
    for (const grp of sortedDivs) {
      grp.items.sort(compareItems);
      sections.push({ id: `div_${grp.title}`, title: grp.title, items: grp.items });
    }
  } else {
    const overall = [...allItems].sort(compareItems);
    const sexPrefix = cfg.sexFilter === 'F'
      ? 'Kvinder'
      : (cfg.sexFilter === 'M' ? 'Mænd' : (cfg.sexFilter === 'Mx' ? 'Mx' : 'Alle Løftere'));
    sections.push({ id: 'overall', title: `${DISC_NAMES[discMode]} — ${sexPrefix}`, items: overall });
  }

  // Placering inden for hver sektion
  for (const sec of sections) {
    let rankCounter = 1;
    for (const item of sec.items) {
      if (!item.isDisqMode && item.dispKg > 0) {
        item.rank = rankCounter++;
      } else {
        item.rank = null;
      }
    }
  }

  const showExtraDotsCol = !isSelectedFormulaDots && effectiveSortBy === 'dots';
  const pointsColTitle = activeFormulaShort;
  const kgColTitle = discMode === 'all' ? 'Total' : `Bedste ${discMode}`;

  const renderRankBadge = (rank, isDisq) => {
    if (isDisq) return `<span class="res-rank-dq" title="DNF — Ikke gennemført alle 3 discipliner">DNF</span>`;
    if (!rank) return `<span class="muted">—</span>`;
    if (rank === 1) return `<span class="medal-badge medal-gold">🥇 1</span>`;
    if (rank === 2) return `<span class="medal-badge medal-silver">🥈 2</span>`;
    if (rank === 3) return `<span class="medal-badge medal-bronze">🥉 3</span>`;
    return `<span class="res-rank-num">${rank}.</span>`;
  };

  const renderAttemptsForRow = (lifter) => {
    const renderThree = (arr, statuses) => [0, 1, 2].map(i => {
      const val = Number(arr[i]) || 0;
      const st = statuses[i];
      if (st === 'skip') return `<td class="cell-skip">PASS</td>`;
      const cls = st === 'good' ? 'cell-good' : (st === 'bad' ? 'cell-bad strike' : 'muted');
      return `<td class="${cls}">${val > 0 ? val.toFixed(1) : '—'}</td>`;
    }).join('');

    if (discMode === 'SQ') return renderThree(lifter.sq, lifter.sqStatus);
    if (discMode === 'BP') return renderThree(lifter.bp, lifter.bpStatus);
    if (discMode === 'DL') return renderThree(lifter.dl, lifter.dlStatus);

    return renderThree(lifter.sq, lifter.sqStatus) +
           renderThree(lifter.bp, lifter.bpStatus) +
           renderThree(lifter.dl, lifter.dlStatus);
  };

  const renderPodiumHtml = (sec) => {
    if (!cfg.showPodium || cfg.groupBy === 'weightclass') return '';
    const winners = sec.items.filter(i => i.rank && i.rank <= 3);
    if (winners.length === 0) return '';

    const metricStr = (it) => {
      if (effectiveSortBy === 'total') {
        return `${it.dispKg.toFixed(1)} kg <small>(${it.dispSelectedPts.toFixed(2)} ${pointsColTitle})</small>`;
      }
      const pts = effectiveSortBy === 'dots' ? it.dispDotsPts : it.dispSelectedPts;
      const lbl = effectiveSortBy === 'dots' ? 'DOTS' : pointsColTitle;
      return `${pts.toFixed(2)} ${lbl} <small>(${it.dispKg.toFixed(1)} kg)</small>`;
    };

    const subDetailStr = (it) => {
      if (discMode === 'all') {
        return `SQ ${it.dispSQ || 0} • BP ${it.dispBP || 0} • DL ${it.dispDL || 0}`;
      }
      return `${it.stats.division}${it.stats.age ? ` (${it.stats.age} år)` : ''} • ${it.stats.weightClass}`;
    };

    const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
    const ordered = winners.length >= 2
      ? [winners.find(w => w.rank === 2), winners.find(w => w.rank === 1), winners.find(w => w.rank === 3)].filter(Boolean)
      : winners;

    return `
      <div class="res-podium-grid">
        ${ordered.map(w => `
          <div class="podium-card podium-rank-${w.rank}">
            <div class="podium-emoji-left" aria-hidden="true">${medals[w.rank]}</div>
            <div class="podium-center-stack">
              <div class="podium-medal">${w.rank}. PLADS</div>
              <div class="podium-name">${escapeHtml(w.lifter.name)}</div>
              <div class="podium-score">${metricStr(w)}</div>
              <div class="podium-lifts muted">${escapeHtml(subDetailStr(w))}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  };

  const rankTargetLabel = effectiveSortBy === 'total'
    ? (discMode === 'all' ? 'Total (kg)' : `${DISC_NAMES[discMode]} (kg)`)
    : (effectiveSortBy === 'dots'
        ? 'DOTS'
        : activeFormulaShort);
  const ageSub = ageMode !== 'none' ? ` • Alderskorrektion: ${AGE_CORRECTION_MODES[ageMode]?.name.split(' (')[0] || ageMode}` : '';
  const mxSub = s.settings.forceAllMx ? ' • Alle i Mx-kategori' : '';
  const forecastSub = cfg.useForecast ? ' • Forecast' : '';
  const sortSubtitle = `Resultatliste - ${DISC_NAMES[discMode]} • Rangeret efter ${rankTargetLabel}${ageSub}${mxSub}${forecastSub}`;

  // Ved enkelt-disciplin viser vi altid de 3 forsøg (SQ1-3 / BP1-3 / DL1-3) da der er masser af plads i tabellen!
  const showIndividualAttempts = discMode !== 'all' || cfg.showAllAttempts;

  container.innerHTML = `
    <div class="results-page ${embeddedOnProjector ? 'results-on-projector' : ''}">
      <div class="card res-header-card">
        <div class="res-title-row">
          <div>
            <div class="proj-meet-label">🏆 RESULTATLISTE</div>
            <h1 class="res-main-title">${escapeHtml(s.meetName)}</h1>
            <p class="res-subtitle">${escapeHtml(sortSubtitle)}</p>
          </div>

          ${!embeddedOnProjector && !isExternalScreen ? `
            <div class="btn-row no-print">
              <button type="button" class="btn ${isProjectorShowingResults ? 'btn-good' : 'btn-outline'} btn-sm" id="btn-res-to-proj" title="Vis denne resultatside live på projektorskærmen">
                📽️ ${isProjectorShowingResults ? 'Vises på projektor ✓' : 'Vis på projektor'}
              </button>
              <button type="button" class="btn btn-outline btn-sm" id="btn-res-csv">⬇ CSV (Excel)</button>
              <button type="button" class="btn btn-outline btn-sm" id="btn-res-print">🖨️ Print / PDF</button>
            </div>
          ` : ''}
        </div>

        <div class="res-controls-bar no-print ${isProjectorView ? 'res-projector-filters-hidden' : ''}">
          <div class="control-group">
            <label>Disciplin</label>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${discMode === 'all' ? 'active' : ''}" data-res-disc="all" title="Samlet 3-kamp (Squat, Bænkpres & Dødløft)">🏆 SBD</button>
              <button type="button" class="proj-mode-btn ${discMode === 'SQ' ? 'active' : ''}" data-res-disc="SQ" title="Squat">SQ</button>
              <button type="button" class="proj-mode-btn ${discMode === 'BP' ? 'active' : ''}" data-res-disc="BP" title="Bænkpres">BP</button>
              <button type="button" class="proj-mode-btn ${discMode === 'DL' ? 'active' : ''}" data-res-disc="DL" title="Dødløft">DL</button>
            </div>
          </div>

          <div class="control-group">
            <label>Opdeling</label>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${cfg.groupBy === 'overall' ? 'active' : ''}" data-res-group="overall">Alle</button>
              <button type="button" class="proj-mode-btn ${cfg.groupBy === 'sex' ? 'active' : ''}" data-res-group="sex">Køn</button>
              <button type="button" class="proj-mode-btn ${cfg.groupBy === 'weightclass' ? 'active' : ''}" data-res-group="weightclass">Vægtklasse</button>
              <button type="button" class="proj-mode-btn ${cfg.groupBy === 'division' ? 'active' : ''}" data-res-group="division">Kategori</button>
            </div>
          </div>

          <div class="control-group">
            <label>Rangér efter</label>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${effectiveSortBy === 'selected' ? 'active' : ''}" data-res-sort="selected" title="Valgt pointsystem (${escapeHtml(activeFormulaObj.name)})">
                ⭐ ${activeFormulaShort}
              </button>
              ${!isSelectedFormulaDots ? `
                <button type="button" class="proj-mode-btn ${effectiveSortBy === 'dots' ? 'active' : ''}" data-res-sort="dots">
                  DOTS
                </button>
              ` : ''}
              <button type="button" class="proj-mode-btn ${effectiveSortBy === 'total' ? 'active' : ''}" data-res-sort="total">
                ${discMode === 'all' ? 'Total (kg)' : 'Kg'}
              </button>
            </div>
          </div>

          <div class="control-group">
            <label>Køn</label>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${cfg.sexFilter === 'ALL' ? 'active' : ''}" data-res-sex="ALL">Alle</button>
              <button type="button" class="proj-mode-btn ${cfg.sexFilter === 'F' ? 'active' : ''}" data-res-sex="F">K</button>
              <button type="button" class="proj-mode-btn ${cfg.sexFilter === 'M' ? 'active' : ''}" data-res-sex="M">M</button>
              <button type="button" class="proj-mode-btn ${cfg.sexFilter === 'Mx' ? 'active' : ''}" data-res-sex="Mx">Mx</button>
            </div>
          </div>

          <div class="control-group res-toggles-right">
            <label>Visning</label>
            <div class="btn-row">
              ${discMode === 'all' ? `
                <button type="button" class="btn btn-xs ${cfg.showAllAttempts ? 'btn-primary' : 'btn-outline'}" id="btn-res-attempts">
                  Alle 9 løft
                </button>
              ` : ''}
              ${cfg.groupBy !== 'weightclass' ? `
                <button type="button" class="btn btn-xs ${cfg.showPodium ? 'btn-primary' : 'btn-outline'}" id="btn-res-podium">
                  🥇 Podie
                </button>
                <button type="button" class="btn btn-xs ${cfg.showWeightClassCol ? 'btn-primary' : 'btn-outline'}" id="btn-res-wc-col">
                  ⚖️ Vægtklasse
                </button>
              ` : ''}
              ${cfg.groupBy !== 'division' ? `
                <button type="button" class="btn btn-xs ${cfg.showDivisionCol ? 'btn-primary' : 'btn-outline'}" id="btn-res-div-col">
                  🏷️ Kategori
                </button>
              ` : ''}
              <button type="button" class="btn btn-xs ${cfg.showRecords ? 'btn-primary' : 'btn-outline'}" id="btn-res-records" title="Markér skolerekorder med 🏅">
                🏅 Rekorder
              </button>
              ${discMode === 'all' ? `
                <button type="button" class="btn btn-xs ${cfg.showLiftPoints ? 'btn-primary' : 'btn-outline'}" id="btn-res-lift-pts" title="Vis ${escapeHtml(activeFormulaShort)} i parentes efter hvert enkeltløft">
                  ${escapeHtml(activeFormulaShort)}
                </button>
              ` : ''}
              <button type="button" class="btn btn-xs ${cfg.useForecast ? 'btn-warn' : 'btn-outline'}" id="btn-res-forecast" title="Medregn planlagte/afventende løft (Forecast)">
                🔮 Forecast
              </button>
            </div>
          </div>
        </div>

        ${!isProjectorView && !anyOfficialLift && !cfg.useForecast && s.lifters.length > 0 ? `
          <div class="res-empty-hint no-print">
            💡 Der er endnu ingen godkendte løft i ${DISC_NAMES[discMode].toLowerCase()}. Klik på <strong>🔮 Forecast</strong> herover hvis du vil forhåndsvise stillingen ud fra startvægtene.
          </div>
        ` : ''}
      </div>

      ${sections.length > 0 ? sections.map(sec => `
        <div class="card res-section-card">
          <div class="res-section-head">
            <h2>${escapeHtml(sec.title)}</h2>
            <span class="muted">${sec.items.length} ${sec.items.length === 1 ? 'løfter' : 'løftere'}</span>
          </div>

          ${renderPodiumHtml(sec)}

          <div class="table-wrapper">
            <table class="results-table res-standings-table">
              <thead>
                <tr>
                  <th style="width:70px">#</th>
                  <th class="name-col">Løfter</th>
                  ${cfg.groupBy === 'overall' ? '<th>Køn</th>' : ''}
                  ${(cfg.groupBy === 'division' || cfg.showDivisionCol) ? '<th>Kategori</th>' : ''}
                  ${(cfg.groupBy === 'weightclass' || cfg.showWeightClassCol) ? '<th>Vægtklasse</th>' : ''}
                  ${showBW ? '<th>KV</th>' : ''}
                  ${discMode === 'all'
                    ? (showIndividualAttempts
                        ? '<th>SQ1</th><th>SQ2</th><th>SQ3</th><th>BP1</th><th>BP2</th><th>BP3</th><th>DL1</th><th>DL2</th><th>DL3</th>'
                        : '<th>Squat</th><th>Bænkpres</th><th>Dødløft</th>')
                    : `<th>${discMode}1</th><th>${discMode}2</th><th>${discMode}3</th>`
                  }
                  <th class="${effectiveSortBy === 'total' ? 'res-sorted-col' : ''}">${kgColTitle} ${effectiveSortBy === 'total' ? '▼' : ''}</th>
                  <th class="${effectiveSortBy === 'selected' ? 'res-sorted-col' : ''}">${escapeHtml(pointsColTitle)} ${effectiveSortBy === 'selected' ? '▼' : ''}</th>
                  ${showExtraDotsCol ? `<th class="res-sorted-col">DOTS ▼</th>` : ''}
                </tr>
              </thead>
              <tbody>
                ${sec.items.map(item => {
                  const { lifter, stats, rank, isDisqMode, dispSQ, dispBP, dispDL, dispSQPts, dispBPPts, dispDLPts, dispKg, dispSelectedPts, dispDotsPts } = item;
                  const rowMedalCls = rank === 1 ? 'res-row-gold' : (rank === 2 ? 'res-row-silver' : (rank === 3 ? 'res-row-bronze' : ''));
                  const hasAgeBonus = ageMode !== 'none' && Math.abs(stats.ageCoeff - 1) > 0.001;
                  const bmSex = archiveBenchmarks[discMode]?.[stats.effectiveSex] || makeSlot();
                  const canShowRec = cfg.showRecords && otherMeets.length > 0;
                  const isKgTotalRec = canShowRec && !isDisqMode && dispKg > 0 && dispKg >= (bmSex.kg - 0.0001);
                  const isPtsTotalRec = canShowRec && !isDisqMode && dispSelectedPts > 0 && dispSelectedPts >= (bmSex.pts - 0.0001);
                  const isArchiveRecord = isKgTotalRec || isPtsTotalRec;

                  const buildRecEmoji = (slot, isKg, label) => {
                    const holders = isKg ? (slot.kgHolders || []) : (slot.ptsHolders || []);
                    const others = holders.filter(h => !(h.meetId === s.id && h.lifterId === lifter.id));
                    const totalCnt = Math.max(holders.length, 1);
                    if (totalCnt > 1 && others.length > 0) {
                      const othersStr = others.map(h => `${h.name} (${h.shortMeet})`).join(', ');
                      return `<span class="lift-rec-emoji lift-rec-shared" title="Delt skolerekord i ${escapeHtml(label)} med: ${escapeHtml(othersStr)}">🏅<small class="rec-x-count">×${totalCnt}</small></span>`;
                    }
                    return `<span class="lift-rec-emoji" title="Skolerekord i ${escapeHtml(label)}">🏅</span>`;
                  };

                  const renderLiftCell = (kg, pts, dCode) => {
                    if (!kg || kg <= 0) return '—';
                    const bm = archiveBenchmarks[dCode]?.[stats.effectiveSex] || makeSlot();
                    const kgRec = canShowRec && kg >= (bm.kg - 0.0001);
                    const ptsRec = canShowRec && pts > 0 && pts >= (bm.pts - 0.0001);
                    const kgPart = `${kg.toFixed(1)}${kgRec ? buildRecEmoji(bm, true, `${dCode} (kg)`) : ''}`;
                    if (cfg.showLiftPoints && pts > 0) {
                      const ptsPart = `<span class="lift-pts-paren">(${pts.toFixed(1)}${ptsRec ? buildRecEmoji(bm, false, `${dCode} (${activeFormulaShort})`) : ''})</span>`;
                      return `${kgPart} ${ptsPart}`;
                    }
                    if (ptsRec && !kgRec) {
                      return `${kgPart}${buildRecEmoji(bm, false, `${dCode} (${activeFormulaShort})`)}`;
                    }
                    return kgPart;
                  };

                  // Saml eventuelle delte holdere på navne-badgen
                  let nameBadgeHtml = '';
                  if (isArchiveRecord) {
                    const activeHolders = isKgTotalRec && bmSex.kgHolders.length > 1
                      ? bmSex.kgHolders
                      : (isPtsTotalRec && bmSex.ptsHolders.length > 1 ? bmSex.ptsHolders : []);
                    const coHolders = activeHolders.filter(h => !(h.meetId === s.id && h.lifterId === lifter.id));
                    if (activeHolders.length > 1 && coHolders.length > 0) {
                      const coTxt = coHolders.map(h => `${h.name} (${h.shortMeet})`).join(', ');
                      nameBadgeHtml = `<span class="res-record-badge" title="Delt skolerekord med: ${escapeHtml(coTxt)}">🏅 Delt ×${activeHolders.length}</span>`;
                    } else {
                      nameBadgeHtml = '<span class="res-record-badge" title="Højeste notering i kategorien på tværs af stævner">🏅 Rekord</span>';
                    }
                  }

                  return `
                    <tr class="${rowMedalCls}">
                      <td>${renderRankBadge(rank, isDisqMode)}</td>
                      <td class="name-col">
                        <strong>${escapeHtml(lifter.name)}</strong>
                        ${nameBadgeHtml}
                        ${!stats.isRaw ? '<span class="eqp-mini-tag" title="Equipped / Udstyr">EQP</span>' : ''}
                      </td>
                      ${cfg.groupBy === 'overall' ? `<td>${formatSexShort(stats.effectiveSex)}</td>` : ''}
                      ${(cfg.groupBy === 'division' || cfg.showDivisionCol) ? `
                        <td>
                          <span class="div-mini-pill">${escapeHtml(stats.division)}</span>
                          ${stats.age !== null ? `<small class="muted">(${stats.age})</small>` : ''}
                        </td>
                      ` : ''}
                      ${(cfg.groupBy === 'weightclass' || cfg.showWeightClassCol) ? `<td class="muted">${escapeHtml(stats.weightClass)}</td>` : ''}
                      ${showBW ? `<td>${lifter.bw > 0 ? lifter.bw.toFixed(1) : '—'}</td>` : ''}
                      ${discMode === 'all'
                        ? (showIndividualAttempts
                            ? renderAttemptsForRow(lifter)
                            : `
                              <td class="res-lift-cell">${renderLiftCell(dispSQ, dispSQPts, 'SQ')}</td>
                              <td class="res-lift-cell">${renderLiftCell(dispBP, dispBPPts, 'BP')}</td>
                              <td class="res-lift-cell">${renderLiftCell(dispDL, dispDLPts, 'DL')}</td>
                            `)
                        : renderAttemptsForRow(lifter)
                      }
                      <td class="total-col ${effectiveSortBy === 'total' ? 'res-sorted-cell' : ''}">
                        <strong>${dispKg > 0 ? dispKg.toFixed(1) : '0'}</strong>${isKgTotalRec ? buildRecEmoji(bmSex, true, `${DISC_NAMES[discMode] || discMode} (kg)`) : ''}
                      </td>
                      <td class="${effectiveSortBy === 'selected' ? 'res-sorted-cell' : ''}" ${hasAgeBonus ? `title="Inkl. alderskoefficient ×${stats.ageCoeff.toFixed(3)} (${stats.age} år)"` : ''}>
                        <strong>${dispSelectedPts > 0 ? dispSelectedPts.toFixed(2) : '0.00'}</strong>${isPtsTotalRec ? buildRecEmoji(bmSex, false, `${DISC_NAMES[discMode] || discMode} (${activeFormulaShort})`) : ''}
                        ${hasAgeBonus ? `<small class="age-bonus-mark">*</small>` : ''}
                      </td>
                      ${showExtraDotsCol ? `
                        <td class="res-sorted-cell"><strong>${dispDotsPts > 0 ? dispDotsPts.toFixed(2) : '0.00'}</strong></td>
                      ` : ''}
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `).join('') : `
        <div class="card muted" style="text-align:center;padding:2rem;">
          Ingen løftere fundet med det valgte filter.
        </div>
      `}
    </div>
  `;

  const updateCfg = (patch) => {
    store.update(s2 => {
      s2.resultsConfig = { ...getDefaultResultsConfig(), ...(s2.resultsConfig || {}), ...patch };
    });
  };

  container.querySelectorAll('[data-res-disc]').forEach(btn => {
    btn.onclick = () => updateCfg({ discipline: btn.dataset.resDisc });
  });

  container.querySelectorAll('[data-res-group]').forEach(btn => {
    btn.onclick = () => updateCfg({ groupBy: btn.dataset.resGroup });
  });

  container.querySelectorAll('[data-res-sort]').forEach(btn => {
    btn.onclick = () => updateCfg({ sortBy: btn.dataset.resSort });
  });

  container.querySelectorAll('[data-res-sex]').forEach(btn => {
    btn.onclick = () => updateCfg({ sexFilter: btn.dataset.resSex });
  });

  container.querySelector('#btn-res-attempts')?.addEventListener('click', () => {
    updateCfg({ showAllAttempts: !cfg.showAllAttempts });
  });

  container.querySelector('#btn-res-podium')?.addEventListener('click', () => {
    updateCfg({ showPodium: !cfg.showPodium });
  });

  container.querySelector('#btn-res-wc-col')?.addEventListener('click', () => {
    updateCfg({ showWeightClassCol: !cfg.showWeightClassCol });
  });

  container.querySelector('#btn-res-div-col')?.addEventListener('click', () => {
    updateCfg({ showDivisionCol: !cfg.showDivisionCol });
  });

  container.querySelector('#btn-res-records')?.addEventListener('click', () => {
    updateCfg({ showRecords: !cfg.showRecords });
  });

  container.querySelector('#btn-res-lift-pts')?.addEventListener('click', () => {
    updateCfg({ showLiftPoints: !cfg.showLiftPoints });
  });

  container.querySelector('#btn-res-forecast')?.addEventListener('click', () => {
    updateCfg({ useForecast: !cfg.useForecast });
  });

  container.querySelector('#btn-res-to-proj')?.addEventListener('click', () => {
    store.setProjectorMode(isProjectorShowingResults ? 'competition' : 'results');
  });

  container.querySelector('#btn-res-print')?.addEventListener('click', () => {
    window.print();
  });

  container.querySelector('#btn-res-csv')?.addEventListener('click', () => {
    exportResultsToCSV(s.meetName, discMode, sections, pointsColTitle, showBW);
  });
}

function exportResultsToCSV(meetName, discMode, sections, pointsLabel, includeBW) {
  const kgHeader = discMode === 'all' ? 'Total (kg)' : `Bedste ${discMode} (kg)`;
  const headers = [
    'Sektion', 'Placering', 'Navn', 'Køn', 'Alder', 'Kategori', 'Raw/Eqp', 'Vægtklasse',
    ...(includeBW ? ['Kropsvægt (kg)'] : []),
    ...(discMode === 'all' ? ['Bedste SQ', 'Bedste BP', 'Bedste DL'] : []),
    kgHeader, pointsLabel, 'Alderskoefficient', 'DOTS'
  ];
  const rows = [headers];

  const fmtNum = (n, dec = 1) => (n > 0 ? n.toFixed(dec).replace('.', ',') : '0');

  for (const sec of sections) {
    for (const it of sec.items) {
      rows.push([
        sec.title,
        it.isDisqMode ? 'DNF' : (it.rank || '-'),
        it.lifter.name,
        formatSexShort(it.stats.effectiveSex),
        it.stats.age ?? '',
        it.stats.division,
        it.stats.isRaw ? 'Raw' : 'Eqp',
        it.stats.weightClass,
        ...(includeBW ? [fmtNum(it.lifter.bw, 1)] : []),
        ...(discMode === 'all' ? [fmtNum(it.dispSQ, 1), fmtNum(it.dispBP, 1), fmtNum(it.dispDL, 1)] : []),
        fmtNum(it.dispKg, 1),
        fmtNum(it.dispSelectedPts, 2),
        it.stats.ageCoeff ? it.stats.ageCoeff.toFixed(3).replace('.', ',') : '1,000',
        fmtNum(it.dispDotsPts, 2)
      ]);
    }
  }

  const csvContent = '\uFEFF' + rows
    .map(r => r.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const discSlug = discMode === 'all' ? 'samlet' : discMode.toLowerCase();
  a.download = `${meetName.toLowerCase().replace(/[^a-z0-9æøå]+/gi, '-')}-resultater-${discSlug}.csv`;
  a.click();
}
