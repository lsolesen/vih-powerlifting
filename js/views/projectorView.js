import { computeLifterStats } from '../logic/formulas.js';
import { getQueueForGroup } from '../logic/order.js';

export function renderProjectorView(container, store) {
  const s = store.state;
  const showBW = Boolean(s.settings.showBodyweightOnPublic);
  const showWC = s.settings.showWeightClassesOnPublic !== false;

  const queue = store.getCurrentQueue();
  const active = queue[0] || null;
  const revealed = store.getActiveRevealedResult();

  const groups = store.getGroups();
  const nextGroupNum = groups.find(g => g > Number(s.currentGroup)) || groups[0];
  const nextGroupQueue = nextGroupNum !== Number(s.currentGroup)
    ? getQueueForGroup(s.lifters, nextGroupNum, s.currentDiscipline)
    : [];

  const groupLifters = s.lifters.filter(l => Number(l.group) === Number(s.currentGroup));
  const enriched = groupLifters.map(l => ({
    lifter: l,
    stats: computeLifterStats(l, s.settings.formula)
  }));

  const byClass = new Map();
  for (const item of enriched) {
    const key = showWC ? item.stats.weightClass : `Gruppe 0${s.currentGroup}`;
    if (!byClass.has(key)) byClass.set(key, []);
    byClass.get(key).push(item);
  }

  for (const list of byClass.values()) {
    if (showWC) {
      list.sort((a, b) => b.stats.total - a.stats.total || a.lifter.bw - b.lifter.bw);
    } else {
      list.sort((a, b) => b.stats.points - a.stats.points || b.stats.total - a.stats.total);
    }
    list.forEach((item, idx) => {
      item.rank = item.stats.total > 0 && !item.stats.isDisqualified ? idx + 1 : '-';
    });

    const byForecast = [...list].sort((a, b) =>
      showWC
        ? (b.stats.forecastTotal - a.stats.forecastTotal || a.lifter.bw - b.lifter.bw)
        : (b.stats.forecastPoints - a.stats.forecastPoints || b.stats.forecastTotal - a.stats.forecastTotal)
    );
    byForecast.forEach((item, idx) => {
      item.forecastRank = item.stats.forecastTotal > 0 ? idx + 1 : '-';
    });
  }

  const timerSec = s.liftTimerEnd ? Math.max(0, Math.ceil((s.liftTimerEnd - Date.now()) / 1000)) : null;

  const spotlightLifter = revealed
    ? {
        lifterId: revealed.lifterId,
        name: revealed.lifterName,
        weight: Number(revealed.weight) || 0,
        attemptNumber: revealed.attemptNumber || 1,
        round: (revealed.attemptNumber || 1) - 1,
        isReliftEnd: false,
        showClock: false
      }
    : (active ? {
        lifterId: active.lifterId,
        name: active.lifter.name,
        weight: active.weight,
        attemptNumber: active.attemptNumber,
        round: active.round,
        isReliftEnd: active.isReliftEnd,
        showClock: Boolean(s.barLoaded && timerSec !== null)
      } : null);

  const { left, chief, right } = s.referees;

  const renderBigLight = (lightData, waitingVoted) => {
    if (revealed && lightData) {
      const isWhite = lightData.decision === 'good';
      const reasonColor = lightData.reason && lightData.reason !== 'red' ? lightData.reason : null;
      return `
        <div class="proj-light-wrap">
          <div class="proj-light ${isWhite ? 'light-white' : 'light-red'}"></div>
          ${!isWhite && reasonColor ? `<div class="reason-bar reason-${reasonColor}"></div>` : ''}
        </div>
      `;
    }
    return `
      <div class="proj-light-wrap">
        <div class="proj-light ${waitingVoted ? 'light-locked' : 'light-off'}"></div>
      </div>
    `;
  };

  const renderAttemptCompact = (lifter, discKey, arr, statuses, showAllThree) => {
    if (!showAllThree) {
      let best = 0;
      const allBad = statuses[0] === 'bad' && statuses[1] === 'bad' && statuses[2] === 'bad';
      for (let i = 0; i < 3; i++) {
        if (statuses[i] === 'good' && arr[i] > best) best = arr[i];
      }
      if (allBad) return `<td class="cell-bad">-</td>`;
      return `<td class="${best > 0 ? 'cell-good' : ''}">${best > 0 ? best.toFixed(1) : '-'}</td>`;
    }
    return [0, 1, 2].map(i => {
      const val = arr[i] || 0;
      const st = statuses[i];
      const isCurrentCell = spotlightLifter && spotlightLifter.lifterId === lifter.id && spotlightLifter.round === i;
      if (st === 'skip') return `<td class="cell-skip ${isCurrentCell ? 'cell-active' : ''}">PASS</td>`;
      const cls = [
        st === 'good' ? 'cell-good' : (st === 'bad' ? 'cell-bad strike' : ''),
        isCurrentCell ? 'cell-active' : ''
      ].filter(Boolean).join(' ');
      return `<td class="${cls}">${val > 0 ? val.toFixed(1) : '-'}</td>`;
    }).join('');
  };

  const colCount = 2 + (showBW ? 1 : 0) + 5 + 5;

  let rowsHtml = '';
  for (const [wc, items] of byClass.entries()) {
    if (showWC) {
      rowsHtml += `<tr class="wc-row"><td colspan="${colCount}">${wc}</td></tr>`;
    }
    for (const { lifter, stats, rank, forecastRank } of items) {
      const isCurrent = spotlightLifter && spotlightLifter.lifterId === lifter.id;
      rowsHtml += `
        <tr class="${isCurrent ? 'active-lifter-row' : ''}">
          <td>${rank}</td>
          <td class="name-col">
            ${isCurrent ? '<span class="active-row-arrow">▶</span>' : ''}
            <strong>${lifter.name}</strong>
          </td>
          ${showBW ? `<td>${lifter.bw > 0 ? lifter.bw.toFixed(1) : '-'}</td>` : ''}
          ${renderAttemptCompact(lifter, 'SQ', lifter.sq, lifter.sqStatus, s.currentDiscipline === 'SQ')}
          ${renderAttemptCompact(lifter, 'BP', lifter.bp, lifter.bpStatus, s.currentDiscipline === 'BP')}
          ${renderAttemptCompact(lifter, 'DL', lifter.dl, lifter.dlStatus, s.currentDiscipline === 'DL')}
          <td class="total-col"><strong>${stats.total > 0 ? stats.total.toFixed(1) : '0'}</strong></td>
          <td><strong>${stats.points > 0 ? stats.points.toFixed(2) : '0.00'}</strong></td>
          <td class="forecast-col">${stats.forecastTotal > 0 ? stats.forecastTotal.toFixed(1) : '-'}</td>
          <td class="forecast-col">${stats.forecastPoints > 0 ? stats.forecastPoints.toFixed(2) : '-'}</td>
          <td class="forecast-col">${forecastRank}</td>
        </tr>
      `;
    }
  }

  const activeAttemptTimers = s.nextAttemptQueue
    .filter(item => !item.confirmed && item.expiresAt > Date.now())
    .map(item => ({
      name: item.lifterName,
      sec: Math.max(0, Math.ceil((item.expiresAt - Date.now()) / 1000))
    }));

  container.innerHTML = `
    <div class="projector-screen">
      <div class="projector-top-stage ${revealed ? 'stage-revealed' : ''}">
        <div class="projector-spotlight">
          <div class="proj-meet-label">${s.meetName} • Gruppe 0${s.currentGroup} • ${s.currentDiscipline === 'SQ' ? 'SQUAT' : (s.currentDiscipline === 'BP' ? 'BÆNKPRES' : 'DØDLØFT')}</div>
          ${spotlightLifter ? `
            <div class="proj-lifter-name">${spotlightLifter.name}</div>
            <div class="proj-lifter-meta">
              <span class="proj-weight">${spotlightLifter.weight.toFixed(1)} kg</span>
              <span class="proj-attempt-tag">${spotlightLifter.attemptNumber}. forsøg${spotlightLifter.isReliftEnd ? ' (Omløft)' : ''}</span>
              ${spotlightLifter.showClock ? `<span class="proj-clock ${timerSec <= 15 ? 'clock-urgent' : ''}">${timerSec}s</span>` : ''}
            </div>
          ` : `<div class="proj-lifter-name">Gruppe 0${s.currentGroup} færdig</div>`}
        </div>

        <div class="projector-lights-panel">
          <div class="lights-row">
            ${renderBigLight(revealed?.lights?.left, Boolean(left?.decision))}
            ${renderBigLight(revealed?.lights?.chief, Boolean(chief?.decision))}
            ${renderBigLight(revealed?.lights?.right, Boolean(right?.decision))}
          </div>
        </div>
      </div>

      <div class="projector-table-box">
        <table class="results-table proj-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Løfter</th>
              ${showBW ? '<th>KV</th>' : ''}
              ${s.currentDiscipline === 'SQ' ? '<th>SQ1</th><th>SQ2</th><th>SQ3</th>' : '<th>SQ</th>'}
              ${s.currentDiscipline === 'BP' ? '<th>BP1</th><th>BP2</th><th>BP3</th>' : '<th>BP</th>'}
              ${s.currentDiscipline === 'DL' ? '<th>DL1</th><th>DL2</th><th>DL3</th>' : '<th>DL</th>'}
              <th>Total</th>
              <th>Points</th>
              <th>Fcst Kg</th>
              <th>Fcst Pts</th>
              <th>#</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>

      <div class="projector-bottom-queues">
        <div class="queue-panel">
          <div class="queue-header">Nuværende gruppe (Rækkefølge)</div>
          ${queue.slice(0, 5).map((q, idx) => `
            <div class="queue-row ${idx === 0 && !revealed ? 'q-first' : ''}">
              <span>${idx + 1}. ${q.lifter.name}</span>
              <span>${q.discipline}${q.attemptNumber} • <strong>${q.weight.toFixed(1)} kg</strong></span>
            </div>
          `).join('') || '<div class="muted p-sm">Ingen ventende løft</div>'}
        </div>

        <div class="queue-panel">
          <div class="queue-header">Næste gruppe (Gruppe 0${nextGroupNum})</div>
          ${nextGroupQueue.slice(0, 5).map((q, idx) => `
            <div class="queue-row">
              <span>${idx + 1}. ${q.lifter.name}</span>
              <span>${q.discipline}${q.attemptNumber} • <strong>${q.weight.toFixed(1)} kg</strong></span>
            </div>
          `).join('') || '<div class="muted p-sm">Ingen næste gruppe</div>'}
        </div>

        <div class="queue-panel">
          <div class="queue-header">Meld næste vægt (60s ur)</div>
          ${activeAttemptTimers.map(t => `
            <div class="queue-row">
              <span>${t.name}</span>
              <strong class="${t.sec <= 15 ? 'text-danger' : ''}">${t.sec}s</strong>
            </div>
          `).join('') || '<div class="muted p-sm">Alle vægte er meldt ind</div>'}
        </div>
      </div>
    </div>
  `;
}
