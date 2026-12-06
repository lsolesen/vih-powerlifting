import { computeLifterStats, FORMULAS } from '../logic/formulas.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getDefaultResultsConfig() {
  return {
    groupBy: 'overall',       // 'overall' | 'sex' | 'weightclass'
    sortBy: 'selected',       // 'selected' | 'dots' | 'total'
    sexFilter: 'ALL',         // 'ALL' | 'F' | 'M'
    showAllAttempts: false,   // false = kun bedste løft, true = alle 9 forsøg
    showPodium: true,         // Top-3 podiekort
    useForecast: false        // false = kun godkendte løft, true = inkl. forventede/planlagte løft
  };
}

export function renderResultsView(container, store, options = {}) {
  const { embeddedOnProjector = false, isExternalScreen = false } = options;
  const s = store.state;
  const cfg = { ...getDefaultResultsConfig(), ...(s.resultsConfig || {}) };

  const activeFormulaKey = s.settings.formula || 'dots';
  const activeFormulaObj = FORMULAS[activeFormulaKey] || FORMULAS.dots;
  const activeFormulaShort = activeFormulaObj.shortName || activeFormulaObj.name.split(' ')[0] || 'Points';
  const isSelectedFormulaDots = activeFormulaKey === 'dots';

  // Hvis stævnets valgte pointsystem allerede er DOTS og sortBy stod på 'dots', normaliseres til 'selected'
  const effectiveSortBy = (cfg.sortBy === 'dots' && isSelectedFormulaDots) ? 'selected' : cfg.sortBy;

  const showBW = Boolean(s.settings.showBodyweightOnPublic);
  const isProjectorShowingResults = s.projectorMode === 'results';

  // Berig alle aktive løftere med stats
  const allItems = s.lifters
    .filter(l => l.active !== false)
    .filter(l => cfg.sexFilter === 'ALL' || l.sex === cfg.sexFilter)
    .map(lifter => {
      const stats = computeLifterStats(lifter, activeFormulaKey);
      const dispTotal = cfg.useForecast ? stats.forecastTotal : stats.total;
      const dispSelectedPts = cfg.useForecast ? stats.forecastPoints : stats.points;
      const dispDotsPts = cfg.useForecast ? stats.forecastDotsPoints : stats.dotsPoints;
      const dispSQ = cfg.useForecast ? stats.fSQ : stats.bestSQ;
      const dispBP = cfg.useForecast ? stats.fBP : stats.bestBP;
      const dispDL = cfg.useForecast ? stats.fDL : stats.bestDL;

      return {
        lifter,
        stats,
        dispTotal,
        dispSelectedPts,
        dispDotsPts,
        dispSQ,
        dispBP,
        dispDL
      };
    });

  // Tjek om stævnet endnu ikke har nogen godkendte løft (så vi kan vise et venligt hint om Forecast)
  const anyOfficialTotal = s.lifters.some(l => computeLifterStats(l, activeFormulaKey).total > 0);

  // Sorteringsfunktion ud fra valgt kriterie (valgt pointsystem, specifik DOTS eller rå Total i kg)
  const getPrimaryScore = (item) => {
    if (effectiveSortBy === 'total') return item.dispTotal;
    if (effectiveSortBy === 'dots') return item.dispDotsPts;
    return item.dispSelectedPts;
  };

  const compareItems = (a, b) => {
    const aValid = !a.stats.isDisqualified && a.dispTotal > 0;
    const bValid = !b.stats.isDisqualified && b.dispTotal > 0;
    if (aValid !== bValid) return aValid ? -1 : 1;

    const diff = getPrimaryScore(b) - getPrimaryScore(a);
    if (Math.abs(diff) > 0.0001) return diff;

    // Tie-breakers: højeste total -> højeste point -> laveste kropsvægt -> lot
    if (b.dispTotal !== a.dispTotal) return b.dispTotal - a.dispTotal;
    if (b.dispSelectedPts !== a.dispSelectedPts) return b.dispSelectedPts - a.dispSelectedPts;
    const aBw = a.lifter.bw > 0 ? a.lifter.bw : 999;
    const bBw = b.lifter.bw > 0 ? b.lifter.bw : 999;
    if (aBw !== bBw) return aBw - bBw;
    return (Number(a.lifter.lot) || 999) - (Number(b.lifter.lot) || 999);
  };

  // Opbyg sektioner ud fra valgt gruppering: Alle samlet | Køn | Vægtklasse
  const sections = [];
  if (cfg.groupBy === 'sex') {
    const females = allItems.filter(i => i.lifter.sex === 'F').sort(compareItems);
    const males = allItems.filter(i => i.lifter.sex === 'M').sort(compareItems);
    if (cfg.sexFilter !== 'M' && females.length > 0) {
      sections.push({ id: 'sex_F', title: 'Kvinder', items: females });
    }
    if (cfg.sexFilter !== 'F' && males.length > 0) {
      sections.push({ id: 'sex_M', title: 'Mænd', items: males });
    }
  } else if (cfg.groupBy === 'weightclass') {
    const map = new Map();
    for (const item of allItems) {
      const wc = item.stats.weightClass;
      if (!map.has(wc)) {
        map.set(wc, { title: wc, order: item.stats.weightClassOrder, items: [] });
      }
      map.get(wc).items.push(item);
    }
    const sortedClasses = Array.from(map.values()).sort((a, b) => a.order - b.order);
    for (const grp of sortedClasses) {
      grp.items.sort(compareItems);
      sections.push({ id: `wc_${grp.title}`, title: grp.title, items: grp.items });
    }
  } else {
    const overall = [...allItems].sort(compareItems);
    const overallTitle = cfg.sexFilter === 'F'
      ? 'Alle Kvinder — Samlet Stilling'
      : (cfg.sexFilter === 'M' ? 'Alle Mænd — Samlet Stilling' : 'Samlet Stilling — Alle Løftere');
    sections.push({ id: 'overall', title: overallTitle, items: overall });
  }

  // Tildel placering (1, 2, 3...) inden for hver sektion
  for (const sec of sections) {
    let rankCounter = 1;
    for (const item of sec.items) {
      if (!item.stats.isDisqualified && item.dispTotal > 0) {
        item.rank = rankCounter++;
      } else {
        item.rank = null;
      }
    }
  }

  const showExtraDotsCol = !isSelectedFormulaDots && effectiveSortBy === 'dots';
  const pointsColTitle = activeFormulaShort;

  const renderRankBadge = (rank, isDisq) => {
    if (isDisq) return `<span class="res-rank-dq" title="Udgået (3 underkendte i en disciplin)">DQ</span>`;
    if (!rank) return `<span class="muted">—</span>`;
    if (rank === 1) return `<span class="medal-badge medal-gold">🥇 1</span>`;
    if (rank === 2) return `<span class="medal-badge medal-silver">🥈 2</span>`;
    if (rank === 3) return `<span class="medal-badge medal-bronze">🥉 3</span>`;
    return `<span class="res-rank-num">${rank}.</span>`;
  };

  const renderNineAttempts = (lifter) => {
    const renderThree = (arr, statuses) => [0, 1, 2].map(i => {
      const val = Number(arr[i]) || 0;
      const st = statuses[i];
      if (st === 'skip') return `<td class="cell-skip">PASS</td>`;
      const cls = st === 'good' ? 'cell-good' : (st === 'bad' ? 'cell-bad strike' : 'muted');
      return `<td class="${cls}">${val > 0 ? val.toFixed(1) : '—'}</td>`;
    }).join('');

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
        return `${it.dispTotal.toFixed(1)} kg <small>(${it.dispSelectedPts.toFixed(2)} ${pointsColTitle})</small>`;
      }
      const pts = effectiveSortBy === 'dots' ? it.dispDotsPts : it.dispSelectedPts;
      const lbl = effectiveSortBy === 'dots' ? 'DOTS' : pointsColTitle;
      return `${pts.toFixed(2)} ${lbl} <small>(${it.dispTotal.toFixed(1)} kg)</small>`;
    };

    const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
    // Vis visuelt i rækkefølgen 2 - 1 - 3 på større skærme når der er mindst 2 vindere
    const ordered = winners.length >= 2
      ? [winners.find(w => w.rank === 2), winners.find(w => w.rank === 1), winners.find(w => w.rank === 3)].filter(Boolean)
      : winners;

    return `
      <div class="res-podium-grid">
        ${ordered.map(w => `
          <div class="podium-card podium-rank-${w.rank}">
            <div class="podium-medal">${medals[w.rank]} ${w.rank}. plads</div>
            <div class="podium-name">${escapeHtml(w.lifter.name)}</div>
            <div class="podium-score">${metricStr(w)}</div>
            <div class="podium-lifts muted">SQ ${w.dispSQ || 0} • BP ${w.dispBP || 0} • DL ${w.dispDL || 0}</div>
          </div>
        `).join('')}
      </div>
    `;
  };

  const sortSubtitle = effectiveSortBy === 'total'
    ? 'Rangeret efter Total (kg)'
    : (effectiveSortBy === 'dots'
        ? 'Rangeret efter DOTS'
        : `Rangeret efter ${activeFormulaObj.name}`);

  container.innerHTML = `
    <div class="results-page ${embeddedOnProjector ? 'results-on-projector' : ''}">
      <div class="card res-header-card">
        <div class="res-title-row">
          <div>
            <div class="proj-meet-label">🏆 RESULTATLISTE ${cfg.useForecast ? '• FORECAST (FORVENTET SLUTSTILLING)' : '• OFFICIEL STILLING'}</div>
            <h1 class="res-main-title">${escapeHtml(s.meetName)}</h1>
            <p class="muted res-subtitle">${sortSubtitle}</p>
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

        <div class="res-controls-bar no-print">
          <div class="control-group">
            <label>Opdeling</label>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${cfg.groupBy === 'overall' ? 'active' : ''}" data-res-group="overall">
                🏆 Alle
              </button>
              <button type="button" class="proj-mode-btn ${cfg.groupBy === 'sex' ? 'active' : ''}" data-res-group="sex">
                ⚥ Køn
              </button>
              <button type="button" class="proj-mode-btn ${cfg.groupBy === 'weightclass' ? 'active' : ''}" data-res-group="weightclass">
                ⚖️ Vægtklasse
              </button>
            </div>
          </div>

          <div class="control-group">
            <label>Rangér efter</label>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${effectiveSortBy === 'selected' ? 'active' : ''}" data-res-sort="selected" title="Stævnets valgte pointsystem fra Indstillinger (${escapeHtml(activeFormulaObj.name)})">
                ⭐ ${isSelectedFormulaDots ? 'DOTS (Valgt pointsystem)' : `${activeFormulaShort} (Valgt pointsystem)`}
              </button>
              ${!isSelectedFormulaDots ? `
                <button type="button" class="proj-mode-btn ${effectiveSortBy === 'dots' ? 'active' : ''}" data-res-sort="dots">
                  🎯 DOTS
                </button>
              ` : ''}
              <button type="button" class="proj-mode-btn ${effectiveSortBy === 'total' ? 'active' : ''}" data-res-sort="total">
                🏋️ Total (kg)
              </button>
            </div>
          </div>

          <div class="control-group">
            <label>Kønsfilter</label>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${cfg.sexFilter === 'ALL' ? 'active' : ''}" data-res-sex="ALL">Alle</button>
              <button type="button" class="proj-mode-btn ${cfg.sexFilter === 'F' ? 'active' : ''}" data-res-sex="F">Kvinder</button>
              <button type="button" class="proj-mode-btn ${cfg.sexFilter === 'M' ? 'active' : ''}" data-res-sex="M">Mænd</button>
            </div>
          </div>

          <div class="control-group res-toggles-right">
            <label>Visning</label>
            <div class="btn-row">
              <button type="button" class="btn btn-xs ${cfg.showAllAttempts ? 'btn-primary' : 'btn-outline'}" id="btn-res-attempts">
                ${cfg.showAllAttempts ? '9 løft ✓' : 'Alle 9 løft'}
              </button>
              ${cfg.groupBy !== 'weightclass' ? `
                <button type="button" class="btn btn-xs ${cfg.showPodium ? 'btn-primary' : 'btn-outline'}" id="btn-res-podium">
                  🥇 Podie
                </button>
              ` : ''}
              <button type="button" class="btn btn-xs ${cfg.useForecast ? 'btn-warn' : 'btn-outline'}" id="btn-res-forecast" title="Medregn planlagte/afventende løft (Forecast)">
                🔮 Forecast
              </button>
            </div>
          </div>
        </div>

        ${!anyOfficialTotal && !cfg.useForecast && s.lifters.length > 0 ? `
          <div class="res-empty-hint no-print">
            💡 Der er endnu ingen godkendte løft i stævnet. Klik på <strong>🔮 Forecast</strong> herover hvis du vil forhåndsvise stillingen ud fra løfternes indmeldte startvægte.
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
                  ${cfg.groupBy !== 'weightclass' ? '<th>Vægtklasse</th>' : ''}
                  ${showBW ? '<th>KV</th>' : ''}
                  ${cfg.showAllAttempts
                    ? '<th>SQ1</th><th>SQ2</th><th>SQ3</th><th>BP1</th><th>BP2</th><th>BP3</th><th>DL1</th><th>DL2</th><th>DL3</th>'
                    : '<th>Squat</th><th>Bænkpres</th><th>Dødløft</th>'
                  }
                  <th class="${effectiveSortBy === 'total' ? 'res-sorted-col' : ''}">Total ${effectiveSortBy === 'total' ? '▼' : ''}</th>
                  <th class="${effectiveSortBy === 'selected' ? 'res-sorted-col' : ''}">${escapeHtml(pointsColTitle)} ${effectiveSortBy === 'selected' ? '▼' : ''}</th>
                  ${showExtraDotsCol ? `<th class="res-sorted-col">DOTS ▼</th>` : ''}
                </tr>
              </thead>
              <tbody>
                ${sec.items.map(item => {
                  const { lifter, stats, rank, dispSQ, dispBP, dispDL, dispTotal, dispSelectedPts, dispDotsPts } = item;
                  const rowMedalCls = rank === 1 ? 'res-row-gold' : (rank === 2 ? 'res-row-silver' : (rank === 3 ? 'res-row-bronze' : ''));
                  return `
                    <tr class="${rowMedalCls}">
                      <td>${renderRankBadge(rank, stats.isDisqualified)}</td>
                      <td class="name-col"><strong>${escapeHtml(lifter.name)}</strong></td>
                      ${cfg.groupBy === 'overall' ? `<td>${lifter.sex === 'F' ? 'K' : 'M'}</td>` : ''}
                      ${cfg.groupBy !== 'weightclass' ? `<td class="muted">${escapeHtml(stats.weightClass)}</td>` : ''}
                      ${showBW ? `<td>${lifter.bw > 0 ? lifter.bw.toFixed(1) : '—'}</td>` : ''}
                      ${cfg.showAllAttempts
                        ? renderNineAttempts(lifter)
                        : `
                          <td>${dispSQ > 0 ? dispSQ.toFixed(1) : '—'}</td>
                          <td>${dispBP > 0 ? dispBP.toFixed(1) : '—'}</td>
                          <td>${dispDL > 0 ? dispDL.toFixed(1) : '—'}</td>
                        `
                      }
                      <td class="total-col ${effectiveSortBy === 'total' ? 'res-sorted-cell' : ''}">
                        <strong>${dispTotal > 0 ? dispTotal.toFixed(1) : '0'}</strong>
                      </td>
                      <td class="${effectiveSortBy === 'selected' ? 'res-sorted-cell' : ''}">
                        <strong>${dispSelectedPts > 0 ? dispSelectedPts.toFixed(2) : '0.00'}</strong>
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
    exportResultsToCSV(s.meetName, sections, pointsColTitle, showBW);
  });
}

function exportResultsToCSV(meetName, sections, pointsLabel, includeBW) {
  const headers = [
    'Kategori', 'Placering', 'Navn', 'Køn', 'Vægtklasse',
    ...(includeBW ? ['Kropsvægt (kg)'] : []),
    'Bedste SQ', 'Bedste BP', 'Bedste DL', 'Total (kg)', pointsLabel, 'DOTS'
  ];
  const rows = [headers];

  const fmtNum = (n, dec = 1) => (n > 0 ? n.toFixed(dec).replace('.', ',') : '0');

  for (const sec of sections) {
    for (const it of sec.items) {
      rows.push([
        sec.title,
        it.stats.isDisqualified ? 'DQ' : (it.rank || '-'),
        it.lifter.name,
        it.lifter.sex === 'F' ? 'K' : 'M',
        it.stats.weightClass,
        ...(includeBW ? [fmtNum(it.lifter.bw, 1)] : []),
        fmtNum(it.dispSQ, 1),
        fmtNum(it.dispBP, 1),
        fmtNum(it.dispDL, 1),
        fmtNum(it.dispTotal, 1),
        fmtNum(it.dispSelectedPts, 2),
        fmtNum(it.dispDotsPts, 2)
      ]);
    }
  }

  const csvContent = '\uFEFF' + rows
    .map(r => r.map(cell => `\"${String(cell ?? '').replace(/\"/g, '\"\"')}\"`).join(';'))
    .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${meetName.toLowerCase().replace(/[^a-z0-9æøå]+/gi, '-')}-resultater.csv`;
  a.click();
}
