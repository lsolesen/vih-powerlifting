import {
  computeLifterStats,
  FORMULAS
} from '../logic/formulas.js';
import { openGlobalModal, closeGlobalModal } from '../ui/modal.js';

let selectedMeetIds = null; // null = alle færdigløftede stævner som standard
let showAllMeetsExpanded = false;
let meetSortKey = 'avgPts'; // 'avgPts' (standard: DOTS/point) | 'avgKg' | 'sumKg'

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isMeetFinished(meet) {
  const lifters = Array.isArray(meet?.lifters) ? meet.lifters.filter(l => l.active !== false) : [];
  if (lifters.length === 0) return false;
  let completedCount = 0;
  for (const l of lifters) {
    const statuses = [
      ...(l.sqStatus || []),
      ...(l.bpStatus || []),
      ...(l.dlStatus || [])
    ];
    for (const st of statuses) {
      if (st === 'pending') return false;
      if (st === 'good' || st === 'bad') completedCount++;
    }
  }
  return completedCount > 0;
}

function getAllStoredMeets(store) {
  const rawMap = store.multi?.meets || {};
  const list = Object.values(rawMap);
  if (list.length > 0) {
    return list.sort((a, b) => {
      const da = String(a?.settings?.meetDate || '');
      const db = String(b?.settings?.meetDate || '');
      if (da && db && da !== db) return da.localeCompare(db);
      return (Number(a?.createdAt) || 0) - (Number(b?.createdAt) || 0);
    });
  }
  return store.state ? [store.state] : [];
}

function getMeetShortLabel(meet) {
  const raw = String(meet?.meetName || 'Stævne').trim();
  const codeMatch = raw.match(/\b([FE]\d{4})\b/i);
  if (codeMatch) return codeMatch[1].toUpperCase();
  return raw.replace(/^Styrkeløftstævne\s*/i, '').trim() || raw;
}

function getMeetSeasonKind(meet) {
  const txt = `${meet?.meetName || ''} ${meet?.settings?.meetDate || ''}`.toLowerCase();
  if (/\be\d{2,4}\b|efterår|-10-|-11-|-12-/.test(txt)) return 'autumn';
  if (/\bf\d{2,4}\b|forår|-03-|-04-|-05-|-06-/.test(txt)) return 'spring';
  return 'other';
}

function buildArchiveRecords(meets, activeFormulaKey) {
  const records = [];

  for (const meet of meets) {
    const meetName = meet.meetName || 'Stævne';
    const shortMeet = getMeetShortLabel(meet);
    const meetDate = meet.settings?.meetDate || '';
    const lifters = Array.isArray(meet.lifters) ? meet.lifters : [];

    for (const lifter of lifters) {
      if (lifter.active === false) continue;
      const stats = computeLifterStats(lifter, { ...(meet.settings || {}), formula: activeFormulaKey });
      const sex = stats.effectiveSex;

      const sqVal = Number(stats.bestSQ) || 0;
      const bpVal = Number(stats.bestBP) || 0;
      const dlVal = Number(stats.bestDL) || 0;
      const liftSumKg = sqVal + bpVal + dlVal;

      const makeLiftObj = (code, kg, pts, dots) => kg > 0 ? {
        meetId: meet.id,
        meetName,
        shortMeet,
        meetDate,
        lifterId: lifter.id,
        name: lifter.name,
        sex,
        bw: Number(lifter.bw) || 0,
        division: stats.division || 'Senior',
        kg,
        pts,
        dots
      } : null;

      const lifts = {
        SQ: makeLiftObj('SQ', sqVal, stats.sqPoints, stats.sqDots),
        BP: makeLiftObj('BP', bpVal, stats.bpPoints, stats.bpDots),
        DL: makeLiftObj('DL', dlVal, stats.dlPoints, stats.dlDots)
      };

      const hasAllThreeLifts = sqVal > 0 && bpVal > 0 && dlVal > 0;
      const totalEntry = (!stats.isDisqualified && hasAllThreeLifts && stats.total > 0) ? {
        meetId: meet.id,
        meetName,
        shortMeet,
        meetDate,
        lifterId: lifter.id,
        name: lifter.name,
        sex,
        bw: Number(lifter.bw) || 0,
        division: stats.division || 'Senior',
        kg: stats.total,
        pts: stats.points,
        dots: stats.dotsPoints,
        sq: sqVal,
        bp: bpVal,
        dl: dlVal
      } : null;

      records.push({
        meetId: meet.id,
        meetName,
        shortMeet,
        meetDate,
        lifterId: lifter.id,
        name: lifter.name,
        sex,
        bw: Number(lifter.bw) || 0,
        division: stats.division || 'Senior',
        sqVal,
        bpVal,
        dlVal,
        liftSumKg,
        lifts,
        totalEntry
      });
    }
  }

  return records;
}

function findBestFor(records, sex, field, mode) {
  const pool = records.filter(r => {
    if (sex !== 'ALL' && r.sex !== sex) return false;
    const entry = field === 'TOTAL' ? r.totalEntry : r.lifts?.[field];
    return entry && entry.kg > 0;
  });

  if (pool.length === 0) return null;

  const getEntry = (r) => (field === 'TOTAL' ? r.totalEntry : r.lifts[field]);
  const getVal = (r) => {
    const entry = getEntry(r);
    if (mode === 'kg') return entry.kg;
    if (mode === 'dots') return entry.dots;
    return entry.pts;
  };

  // Sortér hele puljen efter hovedværdi + styrkeløft-tiebreaker:
  // Ved kg: højeste kg -> laveste kropsvægt -> højeste point -> tidligst sat
  // Ved point: højeste point -> højeste kg -> laveste kropsvægt -> tidligst sat
  const sortedPool = [...pool].sort((a, b) => {
    const va = getVal(a);
    const vb = getVal(b);
    if (Math.abs(vb - va) > 0.0001) return vb - va;
    const ea = getEntry(a);
    const eb = getEntry(b);
    const bwA = ea.bw > 0 ? ea.bw : 9999;
    const bwB = eb.bw > 0 ? eb.bw : 9999;
    if (mode === 'kg') {
      if (Math.abs(bwA - bwB) > 0.001) return bwA - bwB;
      if (Math.abs((eb.pts || 0) - (ea.pts || 0)) > 0.001) return (eb.pts || 0) - (ea.pts || 0);
    } else {
      if (Math.abs((eb.kg || 0) - (ea.kg || 0)) > 0.001) return (eb.kg || 0) - (ea.kg || 0);
      if (Math.abs(bwA - bwB) > 0.001) return bwA - bwB;
    }
    return String(ea.meetDate || '').localeCompare(String(eb.meetDate || ''));
  });

  const topValue = getVal(sortedPool[0]);
  const tiedPool = sortedPool.filter(r => Math.abs(getVal(r) - topValue) <= 0.0001);

  const bestEntry = getEntry(sortedPool[0]);
  const tiedOthers = tiedPool.slice(1).map(r => {
    const e = getEntry(r);
    return {
      name: e.name,
      shortMeet: e.shortMeet,
      bw: e.bw,
      kg: e.kg,
      pts: e.pts
    };
  });

  // Top 5 til den integrerede mini-tabel i hvert rekordkort
  const top5 = sortedPool.slice(0, 5).map((r, idx) => {
    const e = getEntry(r);
    const val = getVal(r);
    const isTiedTop = Math.abs(val - topValue) <= 0.0001;
    return {
      rank: idx + 1,
      isTiedTop,
      name: e.name,
      shortMeet: e.shortMeet,
      bw: e.bw,
      kg: e.kg,
      pts: e.pts,
      value: val
    };
  });

  return {
    ...bestEntry,
    value: topValue,
    mode,
    tieCount: tiedPool.length,
    tiedOthers,
    top5
  };
}

function computeAvgFor(records, sex, field) {
  const pool = records
    .filter(r => sex === 'ALL' || r.sex === sex)
    .map(r => (field === 'TOTAL' ? r.totalEntry : r.lifts?.[field]))
    .filter(e => e && e.kg > 0);

  if (pool.length === 0) return { count: 0, avgKg: 0, avgPts: 0 };
  const avgKg = pool.reduce((s, e) => s + e.kg, 0) / pool.length;
  const ptsPool = pool.filter(e => e.pts > 0);
  const avgPts = ptsPool.length > 0 ? ptsPool.reduce((s, e) => s + e.pts, 0) / ptsPool.length : 0;
  return { count: pool.length, avgKg, avgPts };
}

export function renderStatsView(container, store) {
  const currentMeet = store.state;
  const activeFormulaKey = currentMeet?.settings?.formula || 'dots';
  const activeFormulaObj = FORMULAS[activeFormulaKey] || FORMULAS.dots;
  const activeFormulaShort = activeFormulaObj.shortName || 'DOTS';

  const storedMeets = getAllStoredMeets(store);
  const allMeets = storedMeets.filter(isMeetFinished);
  const excludedCount = storedMeets.length - allMeets.length;
  const allMeetIds = allMeets.map(m => m.id);

  if (selectedMeetIds === null) {
    selectedMeetIds = [...allMeetIds];
  } else {
    selectedMeetIds = selectedMeetIds.filter(id => allMeetIds.includes(id));
  }

  const activeMeets = allMeets.filter(m => selectedMeetIds.includes(m.id));
  const records = buildArchiveRecords(activeMeets, activeFormulaKey);

  const hasMx = records.some(r => r.sex === 'Mx');
  const sexTabs = hasMx ? ['M', 'F', 'Mx'] : ['M', 'F'];

  // Deltagertal & K/M/Mx fordeling til lagkagediagram
  const totalLifters = records.length;
  const avgLiftersPerMeet = activeMeets.length > 0 ? totalLifters / activeMeets.length : 0;
  const countF = records.filter(r => r.sex === 'F').length;
  const countM = records.filter(r => r.sex === 'M').length;
  const countMx = records.filter(r => r.sex === 'Mx').length;

  const pctF = totalLifters > 0 ? (countF / totalLifters) * 100 : 0;
  const pctM = totalLifters > 0 ? (countM / totalLifters) * 100 : 0;
  const pctMx = totalLifters > 0 ? (countMx / totalLifters) * 100 : 0;

  // CSS conic-gradient til lagkagediagrammet
  const stop1 = pctF.toFixed(2);
  const stop2 = (pctF + pctM).toFixed(2);
  const pieGradient = totalLifters > 0
    ? `conic-gradient(#ec4899 0% ${stop1}%, #3b82f6 ${stop1}% ${stop2}%, #a855f7 ${stop2}% 100%)`
    : 'conic-gradient(var(--surface-2) 0% 100%)';

  // Absolut løftet vægt
  let totalAbsSqKg = 0;
  let totalAbsBpKg = 0;
  let totalAbsDlKg = 0;
  let totalAbsAllKg = 0;
  let totalGoodLifts = 0;

  for (const r of records) {
    if (r.sqVal > 0) { totalAbsSqKg += r.sqVal; totalAbsAllKg += r.sqVal; totalGoodLifts++; }
    if (r.bpVal > 0) { totalAbsBpKg += r.bpVal; totalAbsAllKg += r.bpVal; totalGoodLifts++; }
    if (r.dlVal > 0) { totalAbsDlKg += r.dlVal; totalAbsAllKg += r.dlVal; totalGoodLifts++; }
  }

  // Gennemsnit pr. løfter — både samlet og opdelt på M / K (og Mx) for både Total (kg) og DOTS/point
  const avgAllTot = computeAvgFor(records, 'ALL', 'TOTAL');
  const avgMTot = computeAvgFor(records, 'M', 'TOTAL');
  const avgFTot = computeAvgFor(records, 'F', 'TOTAL');
  const avgMxTot = computeAvgFor(records, 'Mx', 'TOTAL');

  // Stævne-statistikker
  const meetStatsList = activeMeets.map(m => {
    const mAllRecs = records.filter(r => r.meetId === m.id);
    const mRecs = mAllRecs.filter(r => r.liftSumKg > 0);
    const mTotRecs = mRecs.filter(r => r.totalEntry && r.totalEntry.kg > 0);
    const avgPts = mTotRecs.length > 0
      ? mTotRecs.reduce((s, x) => s + x.totalEntry.pts, 0) / mTotRecs.length
      : 0;
    const avgKg = mTotRecs.length > 0
      ? mTotRecs.reduce((s, x) => s + x.totalEntry.kg, 0) / mTotRecs.length
      : 0;
    const sumKg = mRecs.reduce((s, x) => s + x.liftSumKg, 0);

    return {
      id: m.id,
      name: m.meetName || 'Stævne',
      shortLabel: getMeetShortLabel(m),
      lifterCount: mAllRecs.length,
      avgPts,
      avgKg,
      sumKg
    };
  });

  const topMeetByAvgPts = [...meetStatsList].sort((a, b) => b.avgPts - a.avgPts)[0] || null;
  const topMeetByAvgKg = [...meetStatsList].sort((a, b) => b.avgKg - a.avgKg)[0] || null;
  const topMeetByTotalKg = [...meetStatsList].sort((a, b) => b.sumKg - a.sumKg)[0] || null;

  // Sortering af stævnetabellen (standard: avgPts / DOTS)
  const sortedMeets = [...meetStatsList].sort((a, b) => (b[meetSortKey] || 0) - (a[meetSortKey] || 0));

  // Stævne-podie øverst (Top 3 stævner efter DOTS/point)
  const top3MeetsDots = [...meetStatsList]
    .filter(m => m.avgPts > 0)
    .sort((a, b) => b.avgPts - a.avgPts)
    .slice(0, 3);

  const fmtKg = (kg) => `${kg.toFixed(1).replace('.', ',')} kg`;
  const fmtPts = (pts) => `${pts.toFixed(2).replace('.', ',')} ${activeFormulaShort}`;

  const MAX_COMPACT_CHIPS = 8;
  const shouldTruncateChips = !showAllMeetsExpanded && allMeets.length > MAX_COMPACT_CHIPS;
  const visibleMeets = shouldTruncateChips ? allMeets.slice(-MAX_COMPACT_CHIPS) : allMeets;
  const hiddenMeetsCount = allMeets.length - visibleMeets.length;

  const sharedRecordPayloads = [];

  // Podie-inspireret skolerekord-kort (ens højde — klik på 'Delt ×N' for at se alle rekordholdere)
  const renderPodiumRecordBox = (kicker, rec, mode, isGoldAccent, discLabel = '', sexCode = '') => {
    if (!rec) {
      return `
        <div class="rec-podium-box rec-empty">
          <div class="rec-podium-emoji">🏅</div>
          <div class="rec-podium-body">
            <div class="rec-subcard-kicker">${kicker}</div>
            <div class="muted" style="font-size:0.84rem">Ingen registreret</div>
          </div>
        </div>
      `;
    }

    const mainVal = mode === 'kg' ? fmtKg(rec.kg) : fmtPts(rec.pts);
    const bwInfo = rec.bw > 0 ? `${rec.bw.toFixed(1).replace('.', ',')} kg` : '';
    const secondaryLine = mode === 'kg'
      ? `${fmtPts(rec.pts)}${bwInfo ? ` • BW ${bwInfo}` : ''} • ${escapeHtml(rec.shortMeet)}`
      : `${fmtKg(rec.kg)} • ${escapeHtml(rec.shortMeet)}`;
    const emoji = mode === 'kg' ? '🏋️' : '🥇';
    const isShared = rec.tieCount > 1;

    let badgeHtml = `<span class="school-record-badge" title="Skolerekord">🏅 Rekord</span>`;
    if (isShared) {
      const payloadIdx = sharedRecordPayloads.length;
      const allHolders = [
        { name: rec.name, shortMeet: rec.shortMeet, bw: rec.bw, kg: rec.kg, pts: rec.pts },
        ...(rec.tiedOthers || [])
      ];
      sharedRecordPayloads.push({
        title: `${discLabel || kicker} (${sexCode === 'F' ? 'Kvinder' : (sexCode === 'M' ? 'Mænd' : 'Mx')})`,
        valueLabel: mainVal,
        mode,
        holders: allHolders
      });
      badgeHtml = `<button type="button" class="school-record-badge school-record-badge-btn" data-shared-rec-idx="${payloadIdx}" title="Klik for at se alle ${rec.tieCount} løftere med denne rekord">🏅 Delt ×${rec.tieCount}</button>`;
    }

    const runnersUp = Array.isArray(rec.top5) ? rec.top5.slice(1, 5) : [];
    const top5Html = runnersUp.length > 0 ? `
      <div class="rec-top5-wrap">
        <table class="rec-top5-table" aria-label="Top 5 ${escapeHtml(discLabel || kicker)}">
          <tbody>
            ${runnersUp.map(item => {
              const rankLabel = item.isTiedTop ? '=1.' : `${item.rank}.`;
              const valStr = mode === 'kg'
                ? `${item.kg.toFixed(1).replace('.', ',')} kg`
                : item.pts.toFixed(2).replace('.', ',');
              const rowTitle = `${item.name} (${item.shortMeet}) — ${fmtKg(item.kg)} / ${fmtPts(item.pts)}${item.bw > 0 ? ` • BW ${item.bw.toFixed(1).replace('.', ',')} kg` : ''}`;
              return `
                <tr class="${item.isTiedTop ? 'rec-top5-row-tied' : ''}" title="${escapeHtml(rowTitle)}">
                  <td class="rec-top5-rank">${rankLabel}</td>
                  <td class="rec-top5-name">${escapeHtml(item.name)} <span class="rec-top5-meet">${escapeHtml(item.shortMeet)}</span></td>
                  <td class="rec-top5-val">${escapeHtml(valStr)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    ` : '';

    return `
      <div class="rec-podium-box rec-podium-box-with-top5 ${isGoldAccent ? 'rec-podium-gold' : 'rec-podium-silver'}">
        <div class="rec-podium-top-row">
          <div class="rec-podium-emoji" aria-hidden="true">${emoji}</div>
          <div class="rec-podium-body">
            <div class="rec-podium-kicker-row">
              <span class="rec-subcard-kicker">${kicker}</span>
              ${badgeHtml}
            </div>
            <div class="rec-podium-val">${escapeHtml(mainVal)}</div>
            <div class="rec-podium-name">${escapeHtml(rec.name)}</div>
            <div class="rec-podium-meta muted">${escapeHtml(secondaryLine)}</div>
          </div>
        </div>
        ${top5Html}
      </div>
    `;
  };

  // Neutralt gennemsnitskort under hver disciplins skolerekorder
  const renderNeutralAvgBox = (avgObj) => `
    <div class="rec-neutral-avg">
      <span class="rec-avg-label">Gennemsnit (${avgObj.count})</span>
      <span class="rec-avg-vals">
        <strong>${avgObj.count > 0 ? fmtKg(avgObj.avgKg) : '—'}</strong>
        <span class="muted">• ${avgObj.avgPts > 0 ? fmtPts(avgObj.avgPts) : '—'}</span>
      </span>
    </div>
  `;

  const fieldsMeta = [
    { key: 'SQ', icon: '🏋️', label: 'Squat' },
    { key: 'BP', icon: '🛋️', label: 'Bænkpres' },
    { key: 'DL', icon: '⛓️', label: 'Dødløft' },
    { key: 'TOTAL', icon: '🏆', label: 'Total' }
  ];

  // Stævne-podie rækkefølge: 2. plads til venstre, 1. plads i midten, 3. plads til højre
  const orderedPodiumMeets = top3MeetsDots.length >= 2
    ? [
        top3MeetsDots[1] ? { ...top3MeetsDots[1], rank: 2 } : null,
        top3MeetsDots[0] ? { ...top3MeetsDots[0], rank: 1 } : null,
        top3MeetsDots[2] ? { ...top3MeetsDots[2], rank: 3 } : null
      ].filter(Boolean)
    : top3MeetsDots.map((m, i) => ({ ...m, rank: i + 1 }));

  const medalsMap = { 1: '🥇', 2: '🥈', 3: '🥉' };

  container.innerHTML = `
    <div class="stats-page">
      <!-- Stævnevælger (kun færdigløftede stævner) -->
      <div class="card stats-meets-card">
        <div class="stats-filter-top">
          <div>
            <h2>📊 Statistik & Skolerekorder</h2>
            <p class="muted" style="margin:0.15rem 0 0">
              <strong>${activeMeets.length}</strong> af <strong>${allMeets.length}</strong> færdigløftede stævner valgt
              ${excludedCount > 0 ? ` • <span>${excludedCount} igangværende/uafsluttet udeladt</span>` : ''}
            </p>
          </div>
          <div class="btn-row stats-quick-btns">
            <button type="button" class="btn ${activeMeets.length === allMeets.length && allMeets.length > 0 ? 'btn-primary' : 'btn-outline'} btn-xs" id="btn-stats-all">Alle (${allMeets.length})</button>
            <button type="button" class="btn btn-outline btn-xs" id="btn-stats-autumn">🍂 Efterår</button>
            <button type="button" class="btn btn-outline btn-xs" id="btn-stats-spring">🌱 Forår</button>
            <button type="button" class="btn btn-outline btn-xs" id="btn-stats-clear">Ryd</button>
          </div>
        </div>

        ${allMeets.length > 0 ? `
          <div class="stats-meet-pills mt-sm">
            ${shouldTruncateChips ? `
              <button type="button" class="stats-meet-pill stats-expand-pill" id="btn-stats-expand">
                + ${hiddenMeetsCount} ældre stævner…
              </button>
            ` : (allMeets.length > MAX_COMPACT_CHIPS ? `
              <button type="button" class="stats-meet-pill stats-expand-pill" id="btn-stats-collapse">
                Vis kun nyeste ${MAX_COMPACT_CHIPS}
              </button>
            ` : '')}
            ${visibleMeets.map(m => {
              const on = selectedMeetIds.includes(m.id);
              const cnt = Array.isArray(m.lifters) ? m.lifters.filter(l => l.active !== false).length : 0;
              return `
                <button type="button" class="stats-meet-pill ${on ? 'is-selected' : ''}" data-stats-meet="${escapeHtml(m.id)}" title="${escapeHtml(m.meetName || 'Stævne')}">
                  <span class="pill-check">${on ? '✓' : '+'}</span>
                  <span>${escapeHtml(getMeetShortLabel(m))}</span>
                  <small>(${cnt})</small>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>

      ${activeMeets.length === 0 ? `
        <div class="card muted" style="text-align:center;padding:2rem;">
          ${allMeets.length === 0
            ? 'Ingen færdigløftede stævner endnu. Igangværende konkurrencer tages først med, når alle forsøg er færdigløftet.'
            : 'Vælg mindst ét færdigløftet stævne herover for at se statistik og skolerekorder.'
          }
        </div>
      ` : `
        <!-- Stævne-podie øverst efter DOTS -->
        ${orderedPodiumMeets.length > 0 ? `
          <div class="card">
            <div class="card-head-flex" style="margin-bottom:0.85rem">
              <h2>🏆 Top-3 stævner efter gennemsnitlig ${escapeHtml(activeFormulaShort)}</h2>
              <span class="muted">Højeste point-snit blandt de valgte stævner</span>
            </div>
            <div class="res-podium-grid" style="margin-bottom:0">
              ${orderedPodiumMeets.map(m => `
                <div class="podium-card podium-rank-${m.rank}">
                  <div class="podium-emoji-left" aria-hidden="true">${medalsMap[m.rank]}</div>
                  <div class="podium-center-stack">
                    <div class="podium-medal">${m.rank}. PLADS</div>
                    <div class="podium-name">${escapeHtml(m.shortLabel)}</div>
                    <div class="podium-score">${fmtPts(m.avgPts)}</div>
                    <div class="podium-lifts muted">Gns. ${fmtKg(m.avgKg)} • ${m.lifterCount} løftere</div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <!-- 5 Nøgletalskort: Samlet løftere, Gns. pr. stævne, Lagkagediagram K/M/Mx, Gns. kg pr. løfter (M/K) & Gns. DOTS pr. løfter (M/K) -->
        <div class="stats-overview-grid">
          <div class="card stats-kpi-card kpi-blue">
            <span class="metric-label">Samlet antal løftere</span>
            <strong class="stats-kpi-big">${totalLifters.toLocaleString('da-DK')}</strong>
            <small class="muted">På tværs af ${activeMeets.length} ${activeMeets.length === 1 ? 'stævne' : 'stævner'}</small>
          </div>

          <div class="card stats-kpi-card kpi-green">
            <span class="metric-label">Gns. deltagere pr. stævne</span>
            <strong class="stats-kpi-big">${avgLiftersPerMeet.toFixed(1).replace('.', ',')}</strong>
            <small class="muted">Deltagere pr. konkurrence</small>
          </div>

          <div class="card stats-kpi-card kpi-gold">
            <span class="metric-label">Fordeling (K / M / Mx)</span>
            <div class="pie-kpi-wrap">
              <div class="mini-pie-chart" style="background:${pieGradient}" title="K: ${Math.round(pctF)}% • M: ${Math.round(pctM)}%${countMx > 0 ? ` • Mx: ${Math.round(pctMx)}%` : ''}"></div>
              <div class="pie-legend">
                <div><span class="pie-dot dot-f"></span><strong>K:</strong> ${countF} (${Math.round(pctF)}%)</div>
                <div><span class="pie-dot dot-m"></span><strong>M:</strong> ${countM} (${Math.round(pctM)}%)</div>
                ${countMx > 0 ? `<div><span class="pie-dot dot-mx"></span><strong>Mx:</strong> ${countMx} (${Math.round(pctMx)}%)</div>` : ''}
              </div>
            </div>
          </div>

          <div class="card stats-kpi-card kpi-blue">
            <span class="metric-label">Gns. Total pr. løfter (kg)</span>
            <strong class="stats-kpi-big">${avgAllTot.count > 0 ? fmtKg(avgAllTot.avgKg) : '—'}</strong>
            <div class="sex-avg-inline muted">
              <span><strong>M:</strong> ${avgMTot.count > 0 ? fmtKg(avgMTot.avgKg) : '—'}</span>
              <span>• <strong>K:</strong> ${avgFTot.count > 0 ? fmtKg(avgFTot.avgKg) : '—'}</span>
              ${avgMxTot.count > 0 ? `<span>• <strong>Mx:</strong> ${fmtKg(avgMxTot.avgKg)}</span>` : ''}
            </div>
          </div>

          <div class="card stats-kpi-card kpi-gold">
            <span class="metric-label">Gns. ${escapeHtml(activeFormulaShort)} pr. løfter</span>
            <strong class="stats-kpi-big">${avgAllTot.avgPts > 0 ? fmtPts(avgAllTot.avgPts) : '—'}</strong>
            <div class="sex-avg-inline muted">
              <span><strong>M:</strong> ${avgMTot.avgPts > 0 ? avgMTot.avgPts.toFixed(1).replace('.', ',') : '—'}</span>
              <span>• <strong>K:</strong> ${avgFTot.avgPts > 0 ? avgFTot.avgPts.toFixed(1).replace('.', ',') : '—'}</span>
              ${avgMxTot.avgPts > 0 ? `<span>• <strong>Mx:</strong> ${avgMxTot.avgPts.toFixed(1).replace('.', ',')}</span>` : ''}
            </div>
          </div>
        </div>

        <!-- 3 Stævne-rekorder: Højeste stævnesnit i DOTS, Højeste stævnesnit i kg & Højeste stævne kilo løftet -->
        <div class="stats-kpi-grid-3">
          <div class="card stats-kpi-card kpi-gold">
            <span class="metric-label">🏆 Højeste stævnesnit (${escapeHtml(activeFormulaShort)})</span>
            <strong class="stats-kpi-big">${topMeetByAvgPts ? fmtPts(topMeetByAvgPts.avgPts) : '—'}</strong>
            <small class="muted">${topMeetByAvgPts ? `${escapeHtml(topMeetByAvgPts.name)} (${topMeetByAvgPts.lifterCount} løftere)` : 'Ingen data'}</small>
          </div>
          <div class="card stats-kpi-card kpi-blue">
            <span class="metric-label">⚖️ Højeste stævnesnit (kg)</span>
            <strong class="stats-kpi-big">${topMeetByAvgKg ? fmtKg(topMeetByAvgKg.avgKg) : '—'}</strong>
            <small class="muted">${topMeetByAvgKg ? `${escapeHtml(topMeetByAvgKg.name)} (${topMeetByAvgKg.lifterCount} løftere)` : 'Ingen data'}</small>
          </div>
          <div class="card stats-kpi-card kpi-green">
            <span class="metric-label">🏋️ Højeste stævne kilo løftet</span>
            <strong class="stats-kpi-big">${topMeetByTotalKg ? fmtKg(topMeetByTotalKg.sumKg) : '—'}</strong>
            <small class="muted">${topMeetByTotalKg ? `${escapeHtml(topMeetByTotalKg.name)} (${(topMeetByTotalKg.sumKg / 1000).toFixed(2).replace('.', ',')} tons)` : 'Ingen data'}</small>
          </div>
        </div>

        <!-- Fire kort med absolut løftet vægt: Squat, Bænkpres, Dødløft og Total til sidst -->
        <div class="card">
          <div class="card-head-flex">
            <h2>🏋️ Absolut vægt løftet</h2>
            <span class="muted">Samlet godkendt vægt i ${activeMeets.length} ${activeMeets.length === 1 ? 'valgt stævne' : 'valgte stævner'}</span>
          </div>
          <div class="abs-four-grid mt-sm">
            <div class="abs-lift-card">
              <span class="abs-card-label">Squat</span>
              <strong class="abs-card-val">${fmtKg(totalAbsSqKg)}</strong>
              <small class="muted">${(totalAbsSqKg / 1000).toFixed(2).replace('.', ',')} tons</small>
            </div>
            <div class="abs-lift-card">
              <span class="abs-card-label">Bænkpres</span>
              <strong class="abs-card-val">${fmtKg(totalAbsBpKg)}</strong>
              <small class="muted">${(totalAbsBpKg / 1000).toFixed(2).replace('.', ',')} tons</small>
            </div>
            <div class="abs-lift-card">
              <span class="abs-card-label">Dødløft</span>
              <strong class="abs-card-val">${fmtKg(totalAbsDlKg)}</strong>
              <small class="muted">${(totalAbsDlKg / 1000).toFixed(2).replace('.', ',')} tons</small>
            </div>
            <div class="abs-lift-card abs-card-total">
              <span class="abs-card-label">Total (SQ + BP + DL)</span>
              <strong class="abs-card-val">${fmtKg(totalAbsAllKg)}</strong>
              <small class="muted">${(totalAbsAllKg / 1000).toFixed(2).replace('.', ',')} tons • ${totalGoodLifts} løft</small>
            </div>
          </div>
        </div>

        <!-- Podie-inspirerede Skolerekorder + Neutralt gennemsnit under hver disciplin (M / K / Mx) -->
        ${sexTabs.map(sexCode => {
          const sexHeading = sexCode === 'M'
            ? '♂️ Mænd (M) — Skolerekorder & Gennemsnit'
            : (sexCode === 'F'
                ? '♀️ Kvinder (K) — Skolerekorder & Gennemsnit'
                : '⚧️ Mx — Skolerekorder & Gennemsnit');

          return `
            <div class="card">
              <div class="card-head-flex">
                <h2>${sexHeading}</h2>
                <span class="muted">${escapeHtml(activeFormulaObj.name)}</span>
              </div>

              <div class="rec-disc-cards-grid mt-sm">
                ${fieldsMeta.map(fm => {
                  const bestPts = findBestFor(records, sexCode, fm.key, 'pts');
                  const bestKg = findBestFor(records, sexCode, fm.key, 'kg');
                  const avgObj = computeAvgFor(records, sexCode, fm.key);
                  return `
                    <div class="rec-discipline-card ${fm.key === 'TOTAL' ? 'rec-card-total' : ''}">
                      <div class="rec-disc-card-title">${fm.icon} ${fm.label}</div>
                      <div class="rec-subcards-pair">
                        ${renderPodiumRecordBox(`Højeste ${escapeHtml(activeFormulaShort)}`, bestPts, 'pts', true, fm.label, sexCode)}
                        ${renderPodiumRecordBox('Højeste kg', bestKg, 'kg', fm.key === 'TOTAL', fm.label, sexCode)}
                        ${renderNeutralAvgBox(avgObj)}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}

        <!-- Sorterbar stævne-rangordning (Gns. DOTS [standard] / Gns. kg / Samlet kg) -->
        <div class="card">
          <div class="card-head-flex">
            <div>
              <h2>📈 Stævner rangeret</h2>
              <p class="muted" style="margin:0.15rem 0 0">Sortér efter gennemsnitspoint, gennemsnitlig løftet vægt eller samlet tonnage.</p>
            </div>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${meetSortKey === 'avgPts' ? 'active' : ''}" data-meet-sort="avgPts">⭐ Gns. ${escapeHtml(activeFormulaShort)}</button>
              <button type="button" class="proj-mode-btn ${meetSortKey === 'avgKg' ? 'active' : ''}" data-meet-sort="avgKg">⚖️ Gns. kg</button>
              <button type="button" class="proj-mode-btn ${meetSortKey === 'sumKg' ? 'active' : ''}" data-meet-sort="sumKg">🏋️ Samlet kg</button>
            </div>
          </div>
          <div class="table-wrapper mt-sm">
            <table class="results-table">
              <thead>
                <tr>
                  <th style="width:54px">#</th>
                  <th class="name-col">Stævne</th>
                  <th>Løftere</th>
                  <th class="${meetSortKey === 'avgPts' ? 'col-sorted-active' : ''}">Gns. ${escapeHtml(activeFormulaShort)}</th>
                  <th class="${meetSortKey === 'avgKg' ? 'col-sorted-active' : ''}">Gns. kg</th>
                  <th class="${meetSortKey === 'sumKg' ? 'col-sorted-active' : ''}">Samlet kg</th>
                </tr>
              </thead>
              <tbody>
                ${sortedMeets.map((m, i) => `
                  <tr class="${i === 0 ? 'res-row-gold' : (i === 1 ? 'res-row-silver' : (i === 2 ? 'res-row-bronze' : ''))}">
                    <td>${i < 3 ? medalsMap[i + 1] : `${i + 1}.`}</td>
                    <td class="name-col"><strong>${escapeHtml(m.name)}</strong></td>
                    <td>${m.lifterCount}</td>
                    <td class="${meetSortKey === 'avgPts' ? 'col-sorted-active' : ''}"><strong>${m.avgPts.toFixed(2).replace('.', ',')}</strong></td>
                    <td class="${meetSortKey === 'avgKg' ? 'col-sorted-active' : ''}"><strong>${fmtKg(m.avgKg)}</strong></td>
                    <td class="${meetSortKey === 'sumKg' ? 'col-sorted-active' : ''}"><strong>${fmtKg(m.sumKg)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    </div>
  `;

  container.querySelectorAll('[data-stats-meet]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.statsMeet;
      if (selectedMeetIds.includes(id)) {
        selectedMeetIds = selectedMeetIds.filter(x => x !== id);
      } else {
        selectedMeetIds = [...selectedMeetIds, id];
      }
      renderStatsView(container, store);
    };
  });

  container.querySelectorAll('[data-meet-sort]').forEach(btn => {
    btn.onclick = () => {
      meetSortKey = btn.dataset.meetSort;
      renderStatsView(container, store);
    };
  });

  container.querySelector('#btn-stats-expand')?.addEventListener('click', () => {
    showAllMeetsExpanded = true;
    renderStatsView(container, store);
  });

  container.querySelector('#btn-stats-collapse')?.addEventListener('click', () => {
    showAllMeetsExpanded = false;
    renderStatsView(container, store);
  });

  container.querySelector('#btn-stats-all')?.addEventListener('click', () => {
    selectedMeetIds = [...allMeetIds];
    renderStatsView(container, store);
  });

  container.querySelector('#btn-stats-clear')?.addEventListener('click', () => {
    selectedMeetIds = [];
    renderStatsView(container, store);
  });

  container.querySelector('#btn-stats-autumn')?.addEventListener('click', () => {
    selectedMeetIds = allMeets.filter(m => getMeetSeasonKind(m) === 'autumn').map(m => m.id);
    renderStatsView(container, store);
  });

  container.querySelector('#btn-stats-spring')?.addEventListener('click', () => {
    selectedMeetIds = allMeets.filter(m => getMeetSeasonKind(m) === 'spring').map(m => m.id);
    renderStatsView(container, store);
  });

  container.querySelectorAll('[data-shared-rec-idx]').forEach(btn => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.sharedRecIdx);
      const info = sharedRecordPayloads[idx];
      if (!info) return;
      openGlobalModal(`
        <div class="modal-card modal-wide">
          <div class="modal-head-row">
            <div>
              <h3>🏅 Delt skolerekord — ${escapeHtml(info.title)}</h3>
              <p class="muted" style="margin:0.2rem 0 0;font-size:0.86rem">
                <strong>${escapeHtml(info.valueLabel)}</strong> • Rangordnet efter styrkeløft-tiebreaker (laveste kropsvægt øverst).
              </p>
            </div>
          </div>
          <div class="table-wrapper mt-sm">
            <table class="results-table">
              <thead>
                <tr>
                  <th style="width:48px">#</th>
                  <th class="name-col">Løfter</th>
                  <th>Stævne</th>
                  <th>Kropsvægt</th>
                  <th>Vægt (kg)</th>
                  <th>${escapeHtml(activeFormulaShort)}</th>
                </tr>
              </thead>
              <tbody>
                ${info.holders.map((h, i) => `
                  <tr class="${i === 0 ? 'res-row-gold' : ''}">
                    <td>${i === 0 ? '🥇' : `${i + 1}.`}</td>
                    <td class="name-col"><strong>${escapeHtml(h.name)}</strong></td>
                    <td>${escapeHtml(h.shortMeet)}</td>
                    <td>${h.bw > 0 ? `${h.bw.toFixed(1).replace('.', ',')} kg` : '—'}</td>
                    <td><strong>${fmtKg(h.kg)}</strong></td>
                    <td>${h.pts > 0 ? fmtPts(h.pts) : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-primary" id="btn-shared-rec-close">Luk</button>
          </div>
        </div>
      `, (root) => {
        root.querySelector('#btn-shared-rec-close')?.addEventListener('click', () => closeGlobalModal());
      });
    };
  });
}
