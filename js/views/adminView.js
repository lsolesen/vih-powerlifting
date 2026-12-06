import { computeLifterStats, FORMULAS } from '../logic/formulas.js';
import { getDL3ChangeConstraints } from '../logic/order.js';
import { openGlobalModal, closeGlobalModal } from '../ui/modal.js';

let browseGroup = null;
let browseDiscipline = null;
let lastMeetId = null;

export function renderAdminView(container, store) {
  const s = store.state;
  if (lastMeetId !== s.id) {
    lastMeetId = s.id;
    browseGroup = Number(s.currentGroup);
    browseDiscipline = s.currentDiscipline;
  }
  if (browseGroup === null) browseGroup = Number(s.currentGroup);
  if (!browseDiscipline) browseDiscipline = s.currentDiscipline;

  const groups = store.getGroups();
  if (!groups.includes(Number(browseGroup))) browseGroup = Number(s.currentGroup);

  const isViewingActive = Number(browseGroup) === Number(s.currentGroup) && browseDiscipline === s.currentDiscipline;

  const queue = store.getCurrentQueue();
  const active = queue[0] || null;
  const onDeck = queue[1] || null;
  const revealed = store.getActiveRevealedResult();
  const unchosenInActiveGroup = store.getUnchosenAttemptsForGroup(s.currentGroup, s.currentDiscipline);

  const tableLifters = s.lifters.filter(l => Number(l.group) === Number(browseGroup));
  const enriched = tableLifters.map(l => ({
    lifter: l,
    stats: computeLifterStats(l, s.settings)
  }));

  const byClass = new Map();
  for (const item of enriched) {
    const wc = item.stats.weightClass;
    if (!byClass.has(wc)) byClass.set(wc, []);
    byClass.get(wc).push(item);
  }

  for (const list of byClass.values()) {
    list.sort((a, b) => b.stats.total - a.stats.total || a.lifter.bw - b.lifter.bw);
    list.forEach((item, idx) => {
      item.rank = item.stats.total > 0 && !item.stats.isDisqualified ? idx + 1 : '-';
    });
    const byForecast = [...list].sort((a, b) => b.stats.forecastTotal - a.stats.forecastTotal || a.lifter.bw - b.lifter.bw);
    byForecast.forEach((item, idx) => {
      item.forecastRank = item.stats.forecastTotal > 0 ? idx + 1 : '-';
    });
  }

  const timerSec = s.liftTimerEnd ? Math.max(0, Math.ceil((s.liftTimerEnd - Date.now()) / 1000)) : null;
  const roundCountdownSec = s.roundCountdownEnd ? Math.max(0, Math.ceil((s.roundCountdownEnd - Date.now()) / 1000)) : 0;
  const scheduledTimeHint = store.getScheduledTimeForGroup(browseGroup, browseDiscipline) || '';

  const isDL = browseDiscipline === 'DL' || s.currentDiscipline === 'DL';
  const totalCols = isDL ? 19 : 18;

  const renderCells = (lifter, discKey, arr, statuses) => {
    return [0, 1, 2].map(idx => {
      const val = Number(arr[idx]) || 0;
      const st = statuses[idx];
      const isCurrent = active && active.lifterId === lifter.id && active.discipline === discKey && active.round === idx;
      const isReliftEnd = Boolean(lifter.reliftAtEnd?.[`${discKey}${idx}`] && st === 'pending');
      const isWaitingChoice = st === 'pending' && val <= 0 && idx > 0 && (statuses[idx - 1] === 'good' || statuses[idx - 1] === 'bad');

      const cls = [
        'attempt-cell',
        st === 'good' ? 'cell-good' : '',
        st === 'bad' ? 'cell-bad' : '',
        st === 'skip' ? 'cell-skip' : '',
        isWaitingChoice ? 'cell-awaiting-choice' : '',
        isCurrent ? 'cell-active' : ''
      ].filter(Boolean).join(' ');

      const label = st === 'skip'
        ? 'PASS'
        : (val > 0 ? `${val.toFixed(1)}${isReliftEnd ? ' ↺' : ''}` : (isWaitingChoice ? '⏳' : '-'));

      return `<td class="${cls}" data-edit-attempt="${lifter.id}:${discKey}:${idx}" title="Klik for at vælge/rette vægt, ny chance, pass eller Good/No lift">${label}</td>`;
    }).join('');
  };

  let tableRowsHtml = '';
  for (const [wc, items] of byClass.entries()) {
    tableRowsHtml += `<tr class="wc-row"><td colspan="${totalCols}">${wc}</td></tr>`;
    for (const { lifter, stats, rank, forecastRank } of items) {
      const isActiveLifter = active && active.lifterId === lifter.id;
      const dl3Rules = isDL ? getDL3ChangeConstraints(lifter, tableLifters, active, s.barLoaded) : null;

      tableRowsHtml += `
        <tr class="${isActiveLifter ? 'active-lifter-row' : ''}">
          <td class="num-col">${rank}.</td>
          <td class="name-col">
            ${isActiveLifter ? '<span class="active-row-arrow">▶</span>' : ''}
            <strong>${lifter.name}</strong>
          </td>
          <td class="num-col">${lifter.lot}</td>
          <td class="num-col">${lifter.bw > 0 ? lifter.bw.toFixed(1) : '<span class="muted">—</span>'}</td>
          ${renderCells(lifter, 'SQ', lifter.sq, lifter.sqStatus)}
          ${renderCells(lifter, 'BP', lifter.bp, lifter.bpStatus)}
          ${renderCells(lifter, 'DL', lifter.dl, lifter.dlStatus)}
          ${isDL ? `
            <td>
              <button class="btn btn-xs ${dl3Rules.canChange ? 'btn-outline' : 'btn-disabled-look'}"
                data-dl3-change="${lifter.id}"
                title="IPF Dødløft 3. forsøg ændring (op/ned, maks 2 gange)">
                Ændr (${dl3Rules.used}/2)
              </button>
            </td>
          ` : ''}
          <td class="num-col total-col"><strong>${stats.total > 0 ? stats.total.toFixed(1) : '0'}</strong></td>
          <td class="num-col">${stats.points > 0 ? stats.points.toFixed(2) : '0.00'}</td>
          <td class="num-col forecast-col">${stats.forecastTotal > 0 ? stats.forecastTotal.toFixed(1) : '0'}</td>
          <td class="num-col forecast-col">${stats.forecastPoints > 0 ? stats.forecastPoints.toFixed(2) : '0.00'}</td>
          <td class="num-col forecast-col">${forecastRank}.</td>
        </tr>
      `;
    }
  }

  const renderAdminRefDot = (pos, titleLabel) => {
    if (revealed && revealed.lights?.[pos]) {
      const light = revealed.lights[pos];
      const isWhite = light.decision === 'good';
      const reasonColor = !isWhite && light.reason && light.reason !== 'red' ? light.reason : null;
      return `
        <div class="adm-ref-dot-wrap" title="${titleLabel}: ${isWhite ? 'Godkendt (Hvid)' : 'Underkendt (Rød)'}">
          <span class="adm-ref-dot ${isWhite ? 'adm-dot-white' : 'adm-dot-red'}"></span>
          <span class="adm-reason-bar ${reasonColor ? `reason-${reasonColor}` : ''}"></span>
        </div>
      `;
    }
    const voted = Boolean(s.referees[pos]?.decision);
    return `
      <div class="adm-ref-dot-wrap" title="${titleLabel}: ${voted ? 'Dom låst ✓' : 'Venter på dommer'}">
        <span class="adm-ref-dot ${voted ? 'adm-dot-locked' : 'adm-dot-off'}">${voted ? '✓' : ''}</span>
        <span class="adm-reason-bar"></span>
      </div>
    `;
  };

  const lockedCount = ['left', 'chief', 'right'].filter(p => Boolean(s.referees[p]?.decision)).length;
  const refCaptionHtml = revealed
    ? `<span class="adm-ref-caption-live" title="${revealed.lifterName}">📽️ ${revealed.lifterName.split(' ')[0]} (${Math.max(1, Math.ceil((revealed.expiresAt - Date.now()) / 1000))}s)</span>`
    : `<span class="muted">${lockedCount > 0 ? `${lockedCount}/3 dommere klar` : 'Dommerlys'}</span>`;

  const fmtCountdown = (sec) => {
    const m = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  container.innerHTML = `
    <div class="admin-layout">
      <div class="control-strip card">
        <div class="control-strip-top">
          <div class="control-group">
            <label>Gruppe</label>
            <select id="adm-group">
              ${groups.map(g => {
                const cnt = s.lifters.filter(l => Number(l.group) === g).length;
                const isLiveGrp = Number(s.currentGroup) === g;
                return `<option value="${g}" ${Number(browseGroup) === g ? 'selected' : ''}>G${g} (${cnt})${isLiveGrp ? ' ●' : ''}</option>`;
              }).join('')}
            </select>
          </div>

          <div class="control-group">
            <label>Disciplin</label>
            <select id="adm-disc">
              <option value="SQ" ${browseDiscipline === 'SQ' ? 'selected' : ''}>Squat (SQ)${s.currentDiscipline === 'SQ' ? ' ●' : ''}</option>
              <option value="BP" ${browseDiscipline === 'BP' ? 'selected' : ''}>Bænkpres (BP)${s.currentDiscipline === 'BP' ? ' ●' : ''}</option>
              <option value="DL" ${browseDiscipline === 'DL' ? 'selected' : ''}>Dødløft (DL)${s.currentDiscipline === 'DL' ? ' ●' : ''}</option>
            </select>
          </div>

          <div class="control-group platform-status-slot">
            <label>Platform-status</label>
            ${isViewingActive ? `
              <span class="active-group-indicator">🟢 Aktiv gruppe</span>
            ` : `
              <button type="button" class="btn btn-warn btn-sm platform-switch-btn" id="btn-make-group-active" title="Skift platformen, projektoren og dommer-iPads til G${browseGroup} (${browseDiscipline})">
                ⚡ Gør G${browseGroup} (${browseDiscipline}) aktiv
              </button>
            `}
          </div>

          <div class="control-divider-v"></div>

          <div class="control-group">
            <label>Projektor viser</label>
            <div class="proj-mode-switch">
              <button type="button" class="proj-mode-btn ${s.projectorMode === 'schedule' ? 'active' : ''}" data-projmode="schedule">📅 Program</button>
              <button type="button" class="proj-mode-btn ${s.projectorMode === 'competition' ? 'active' : ''}" data-projmode="competition">🏋️ Konkurrence</button>
              <button type="button" class="proj-mode-btn ${s.projectorMode === 'results' ? 'active' : ''}" data-projmode="results">🏆 Resultater</button>
            </div>
          </div>

          <div class="control-group">
            <label>Runde-nedtælling ${roundCountdownSec > 0 ? `<strong class="text-warning">(${fmtCountdown(roundCountdownSec)})</strong>` : ''}</label>
            <div class="countdown-mini-bar">
              <button type="button" class="btn btn-outline btn-xs" data-cdmin="5" title="Tæl 5 minutter ned på projektoren">+5m</button>
              <button type="button" class="btn btn-outline btn-xs" data-cdmin="10" title="Tæl 10 minutter ned på projektoren">+10m</button>
              <button type="button" class="btn btn-outline btn-xs" id="btn-cd-clock" data-hint="${scheduledTimeHint}" title="Sæt nedtælling ud fra programtid / klokkeslæt">
                🕒 ${scheduledTimeHint || 'Kl.'}
              </button>
              ${roundCountdownSec > 0 ? `<button type="button" class="btn btn-outline btn-xs text-danger" id="btn-cd-stop" title="Stop nedtælling">✕</button>` : ''}
            </div>
          </div>

          <div class="admin-ref-widget">
            <div class="adm-ref-dots-row">
              ${renderAdminRefDot('left', 'Venstre dommer')}
              ${renderAdminRefDot('chief', 'Hoveddommer')}
              ${renderAdminRefDot('right', 'Højre dommer')}
            </div>
            <div class="adm-ref-caption">${refCaptionHtml}</div>
          </div>
        </div>

        <div class="active-banner">
          <div class="active-main">
            ${active ? `
              <span class="badge-live">G${s.currentGroup} • ${s.currentDiscipline}</span>
              <h2>${active.lifter.name} — <strong>${active.weight.toFixed(1)} kg</strong> <span class="muted">(${active.discipline}${active.attemptNumber}${active.isReliftEnd ? ' • OMLØFT' : ''})</span></h2>
              ${onDeck
                ? `<span class="ondeck-inline muted">Derefter: <strong>${onDeck.lifter.name}</strong> (${onDeck.weight.toFixed(1)} kg)</span>`
                : `<span class="ondeck-inline muted">${unchosenInActiveGroup.length > 0 ? `(${unchosenInActiveGroup.length} vælger næste vægt…)` : `Sidste valgte løft i G${s.currentGroup}`}</span>`
              }
            ` : unchosenInActiveGroup.length > 0 ? `
              <span class="badge-live">G${s.currentGroup} • ${s.currentDiscipline}</span>
              <h2>Afventer næste vægtvalg (${unchosenInActiveGroup.length} ${unchosenInActiveGroup.length === 1 ? 'løfter' : 'løftere'})</h2>
              <button type="button" class="btn btn-outline btn-xs" id="btn-fill-unchosen" title="Tildel minimums-næstevægt (+2,5 kg / samme vægt) med det samme uden at vente på 60s uret">
                ⚡ Sæt min.-vægt for manglende nu
              </button>
            ` : `
              <span class="badge-live">G${s.currentGroup} • ${s.currentDiscipline}</span>
              <h2>Ingen ventende løft i G${s.currentGroup} (${s.currentDiscipline})</h2>
            `}
          </div>

          <div class="action-buttons">
            <button type="button" class="btn ${s.barLoaded ? (timerSec !== null && timerSec <= 15 ? 'btn-bad' : 'btn-good') : 'btn-primary'} btn-bar-timer" id="btn-bar-loaded" ${!active ? 'disabled' : ''}>
              ${s.barLoaded ? `⏱ Stang klar (${timerSec ?? 60}s)` : '🔔 Stang klar (B)'}
            </button>
            <button type="button" class="btn btn-good" id="btn-good-lift" ${!active ? 'disabled' : ''}>✓ Good lift (G)</button>
            <button type="button" class="btn btn-bad" id="btn-no-lift" ${!active ? 'disabled' : ''}>✕ No lift (N)</button>
            <button type="button" class="btn btn-outline" id="btn-reset-lift">↺ Reset (R)</button>
          </div>
        </div>

        <div class="shortcut-hint">
          Genvejstaster: <kbd>B</kbd> Stang klar &nbsp;|&nbsp; <kbd>G</kbd> Good lift &nbsp;|&nbsp; <kbd>N</kbd> No lift &nbsp;|&nbsp; <kbd>R</kbd> Reset &nbsp;|&nbsp; <kbd>Q</kbd>/<kbd>E</kbd> Skift aktiv gruppe &nbsp;|&nbsp; Klik på et løft (fx <strong>⏳</strong>) i tabellen for vægtvalg, ny chance eller pass.
        </div>
      </div>

      ${!isViewingActive ? `
        <div class="browsing-notice-bar">
          <span>👀 Du kigger på deltagere i <strong>G${browseGroup} (${browseDiscipline})</strong> — imens kører <strong>G${s.currentGroup} (${s.currentDiscipline})</strong> videre på platformen og projektoren.</span>
          <div class="btn-row">
            <button type="button" class="btn btn-outline btn-xs" id="btn-back-to-active">Tilbage til G${s.currentGroup} (${s.currentDiscipline})</button>
            <button type="button" class="btn btn-warn btn-xs" id="btn-make-group-active-2">⚡ Gør G${browseGroup} (${browseDiscipline}) aktiv</button>
          </div>
        </div>
      ` : ''}

      <div class="card table-wrapper">
        <table class="results-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Navn (G${browseGroup})</th>
              <th>Lot</th>
              <th title="Kropsvægt (Skjult på offentlige skærme medmindre slået til under Indstillinger)">KV 🔒</th>
              <th>SQ1</th><th>SQ2</th><th>SQ3</th>
              <th>BP1</th><th>BP2</th><th>BP3</th>
              <th>DL1</th><th>DL2</th><th>DL3</th>
              ${isDL ? '<th>DL3 Ændr</th>' : ''}
              <th>Total</th>
              <th>${FORMULAS[s.settings.formula]?.name.split(' ')[0] || 'Points'}</th>
              <th>Fcst Kg</th>
              <th>Fcst Pts</th>
              <th>Fcst #</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml || `<tr><td colspan="${totalCols}">Ingen løftere i G${browseGroup}. Gå til "Løftere".</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#adm-group').addEventListener('change', (e) => {
    browseGroup = Number(e.target.value);
    e.target.blur();
    renderAdminView(container, store);
  });

  container.querySelector('#adm-disc').addEventListener('change', (e) => {
    browseDiscipline = e.target.value;
    e.target.blur();
    renderAdminView(container, store);
  });

  const activateBrowsedGroup = () => {
    store.update(st => {
      st.currentGroup = Number(browseGroup);
      st.currentDiscipline = browseDiscipline;
    });
  };

  container.querySelector('#btn-make-group-active')?.addEventListener('click', activateBrowsedGroup);
  container.querySelector('#btn-make-group-active-2')?.addEventListener('click', activateBrowsedGroup);
  container.querySelector('#btn-back-to-active')?.addEventListener('click', () => {
    browseGroup = Number(s.currentGroup);
    browseDiscipline = s.currentDiscipline;
    renderAdminView(container, store);
  });

  container.querySelector('#btn-fill-unchosen')?.addEventListener('click', () => {
    store.assignDefaultWeightsForUnchosen(s.currentGroup, s.currentDiscipline);
  });

  container.querySelectorAll('[data-projmode]').forEach(btn => {
    btn.onclick = () => store.setProjectorMode(btn.dataset.projmode);
  });

  container.querySelectorAll('[data-cdmin]').forEach(btn => {
    btn.onclick = () => {
      store.startRoundCountdownMinutes(Number(btn.dataset.cdmin));
      if (s.projectorMode !== 'competition') store.setProjectorMode('competition');
    };
  });

  container.querySelector('#btn-cd-clock')?.addEventListener('click', (e) => {
    const defTime = e.currentTarget.dataset.hint || '10:00';
    const inp = prompt('Indtast start-klokkeslæt (TT:MM) eller antal minutter (fx "5"):', defTime);
    if (!inp) return;
    const trimmed = inp.trim();
    if (/^\d+$/.test(trimmed)) {
      store.startRoundCountdownMinutes(parseInt(trimmed, 10));
    } else if (!store.startRoundCountdownToClock(trimmed)) {
      alert('Skriv enten et fremtidigt klokkeslæt i dag (fx 10:30) eller et antal minutter (fx 5).');
      return;
    }
    if (store.state.projectorMode !== 'competition') store.setProjectorMode('competition');
  });

  container.querySelector('#btn-cd-stop')?.addEventListener('click', () => store.clearRoundCountdown());

  container.querySelector('#btn-bar-loaded').addEventListener('click', () => store.setBarLoaded());
  container.querySelector('#btn-good-lift').addEventListener('click', () => store.judgeCurrentLiftManually('good'));
  container.querySelector('#btn-no-lift').addEventListener('click', () => store.judgeCurrentLiftManually('bad'));
  container.querySelector('#btn-reset-lift').addEventListener('click', () => store.resetCurrentLiftTimer());

  container.querySelectorAll('[data-edit-attempt]').forEach(td => {
    td.addEventListener('click', () => {
      const [lifterId, disc, idxStr] = td.dataset.editAttempt.split(':');
      openAttemptQuickModal(store, lifterId, disc, Number(idxStr));
    });
  });

  container.querySelectorAll('[data-dl3-change]').forEach(btn => {
    btn.addEventListener('click', () => {
      openDL3TacticalModal(store, btn.dataset.dl3Change);
    });
  });
}

export function syncAdminBrowseToActive(store) {
  browseGroup = Number(store.state.currentGroup);
  browseDiscipline = store.state.currentDiscipline;
}

function openAttemptQuickModal(store, lifterId, disc, idx) {
  const lifter = store.state.lifters.find(l => l.id === lifterId);
  if (!lifter) return;
  const arr = disc === 'BP' ? lifter.bp : (disc === 'DL' ? lifter.dl : lifter.sq);
  const statuses = disc === 'BP' ? lifter.bpStatus : (disc === 'DL' ? lifter.dlStatus : lifter.sqStatus);

  let suggestedWeight = Number(arr[idx]) || 0;
  if (suggestedWeight <= 0) {
    if (idx > 0 && Number(arr[idx - 1]) > 0) {
      suggestedWeight = statuses[idx - 1] === 'good' ? Number(arr[idx - 1]) + 2.5 : Number(arr[idx - 1]);
    } else {
      suggestedWeight = 25;
    }
  }
  const currentStatus = statuses[idx];

  const statusLabels = {
    pending: Number(arr[idx]) > 0 ? 'Afventer (Valgt)' : 'Afventer vægtvalg',
    good: 'Godkendt (Good lift)',
    bad: 'Underkendt (No lift)',
    skip: 'Stod over (Pass)'
  };

  openGlobalModal(`
    <div class="modal-card modal-wide">
      <div class="modal-head-row">
        <div>
          <span class="lot-badge">${disc}${idx + 1}</span>
          <h3>${lifter.name}</h3>
        </div>
        <span class="status-tag status-${currentStatus}">${statusLabels[currentStatus] || currentStatus}</span>
      </div>

      <div class="quick-weight-box">
        <label>Vægt på forsøget (kg)</label>
        <div class="quick-weight-stepper">
          <button type="button" class="btn btn-outline" data-step="-5">-5</button>
          <button type="button" class="btn btn-outline" data-step="-2.5">-2,5</button>
          <input type="number" step="2.5" id="qm-weight" value="${suggestedWeight}" />
          <button type="button" class="btn btn-outline" data-step="2.5">+2,5</button>
          <button type="button" class="btn btn-outline" data-step="5">+5</button>
          <button type="button" class="btn btn-primary" id="qm-save-weight">✓ Sæt vægt</button>
        </div>
      </div>

      <div class="quick-section-label">Bedømmelse</div>
      <div class="quick-actions-grid two-col">
        <button type="button" class="btn btn-good btn-lg" data-qaction="good">✓ Good lift</button>
        <button type="button" class="btn btn-bad btn-lg" data-qaction="bad">✕ No lift</button>
      </div>

      <div class="quick-section-label">Giv ny chance (Re-lift / Om-løft)</div>
      <div class="quick-actions-grid two-col">
        <button type="button" class="btn btn-primary" data-qaction="relift-now">
          ↺ Ny chance NU<br/><small>Indsæt i normal vægt-rækkefølge</small>
        </button>
        <button type="button" class="btn btn-warn" data-qaction="relift-end">
          ⏭↺ Ny chance TIL SIDST<br/><small>Placeres bagerst i ${idx + 1}. runde</small>
        </button>
      </div>

      <div class="quick-section-label">Stå over (Pass)</div>
      <div class="quick-actions-grid two-col">
        <button type="button" class="btn btn-outline" data-qaction="skip">⏭ Pass dette løft (${disc}${idx + 1})</button>
        <button type="button" class="btn btn-outline text-danger" data-qaction="skip-rest">⏭⏭ Pass resten af ${disc}</button>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="qm-close">Luk (Esc)</button>
      </div>
    </div>
  `, (root) => {
    const weightInp = root.querySelector('#qm-weight');

    root.querySelectorAll('[data-step]').forEach(btn => {
      btn.onclick = () => {
        const delta = parseFloat(btn.dataset.step);
        const cur = parseFloat(weightInp.value) || 20;
        weightInp.value = Math.max(0, cur + delta);
      };
    });

    root.querySelector('#qm-save-weight').onclick = () => {
      const w = parseFloat(weightInp.value) || 0;
      if (w > 0) {
        store.setNextAttemptWeight(lifterId, disc, idx, w, { adminOverride: true });
      }
      closeGlobalModal();
    };

    root.querySelectorAll('[data-qaction]').forEach(btn => {
      btn.onclick = () => {
        const w = parseFloat(weightInp.value) || 0;
        store.applyLiftQuickAction(lifterId, disc, idx, w, btn.dataset.qaction);
        closeGlobalModal();
      };
    });

    root.querySelector('#qm-close').onclick = () => closeGlobalModal();
  });
}

function openDL3TacticalModal(store, lifterId) {
  const s = store.state;
  const lifter = s.lifters.find(l => l.id === lifterId);
  if (!lifter) return;
  const groupLifters = s.lifters.filter(l => Number(l.group) === Number(lifter.group));
  const active = store.getCurrentAttempt();
  const rules = getDL3ChangeConstraints(lifter, groupLifters, active, s.barLoaded);
  const currentDL3 = Number(lifter.dl[2]) || rules.minAllowed;

  openGlobalModal(`
    <div class="modal-card modal-wide">
      <div class="modal-head-row">
        <div>
          <span class="lot-badge">IPF Dødløft 3. forsøg</span>
          <h3>${lifter.name} — Taktisk DL3-ændring</h3>
        </div>
        <span class="ref-pill ref-voted">Brugt: ${rules.used} af 2</span>
      </div>

      <p class="muted" style="margin-top:0.4rem">
        I 3. runde af dødløft må vægten ændres op til <strong>2 gange (både op og ned)</strong>, så længe den er mindst
        <strong>${rules.minAllowed.toFixed(1)} kg</strong> (pga. 2. forsøg / stangens nuværende vægt i runde 3).
      </p>

      <div class="quick-weight-box">
        <label>Ny vægt for DL3 (Nuværende: ${currentDL3 > 0 ? currentDL3.toFixed(1) + ' kg' : 'Ikke sat'})</label>
        <div class="quick-weight-stepper">
          <button type="button" class="btn btn-outline" data-dlstep="-5">-5</button>
          <button type="button" class="btn btn-outline" data-dlstep="-2.5">-2,5</button>
          <input type="number" step="2.5" id="dl3-new-weight" value="${Math.max(currentDL3, rules.minAllowed)}" />
          <button type="button" class="btn btn-outline" data-dlstep="2.5">+2,5</button>
          <button type="button" class="btn btn-outline" data-dlstep="5">+5</button>
          <button type="button" class="btn btn-outline" data-dlstep="10">+10</button>
        </div>
      </div>

      <div id="dl3-err" class="text-danger" style="font-weight:700;margin-bottom:0.5rem"></div>

      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="dl3-cancel">Annuller</button>
        ${rules.used >= 2 ? `<button type="button" class="btn btn-warn" id="dl3-force">Tving ændring (Admin override)</button>` : ''}
        <button type="button" class="btn btn-good" id="dl3-save" ${!rules.canChange && lifter.dlStatus[2] === 'pending' && rules.used >= 2 ? 'disabled' : ''}>
          ✓ Registrér DL3-ændring (${Math.min(2, rules.used + 1)}/2)
        </button>
      </div>
    </div>
  `, (root) => {
    const inp = root.querySelector('#dl3-new-weight');
    const errEl = root.querySelector('#dl3-err');

    root.querySelectorAll('[data-dlstep]').forEach(b => {
      b.onclick = () => {
        const cur = parseFloat(inp.value) || rules.minAllowed;
        inp.value = Math.max(rules.minAllowed, cur + parseFloat(b.dataset.dlstep));
      };
    });

    root.querySelector('#dl3-cancel').onclick = () => closeGlobalModal();

    root.querySelector('#dl3-save')?.addEventListener('click', () => {
      const val = parseFloat(inp.value) || 0;
      const err = store.setNextAttemptWeight(lifterId, 'DL', 2, val, { countAsDL3Change: true });
      if (err) {
        errEl.textContent = err;
        return;
      }
      closeGlobalModal();
    });

    root.querySelector('#dl3-force')?.addEventListener('click', () => {
      const val = parseFloat(inp.value) || 0;
      store.setNextAttemptWeight(lifterId, 'DL', 2, val, { countAsDL3Change: false, adminOverride: true });
      closeGlobalModal();
    });
  });
}
