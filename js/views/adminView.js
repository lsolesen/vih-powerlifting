import { computeLifterStats, FORMULAS } from '../logic/formulas.js';
import { calculatePlateLoad } from '../logic/plates.js';
import { getDL3ChangeConstraints } from '../logic/order.js';
import { openGlobalModal, closeGlobalModal } from '../app.js';

export function renderAdminView(container, store) {
  const s = store.state;
  const groups = store.getGroups();
  const queue = store.getCurrentQueue();
  const active = queue[0] || null;
  const onDeck = queue[1] || null;
  const revealed = store.getActiveRevealedResult();

  const groupLifters = s.lifters.filter(l => Number(l.group) === Number(s.currentGroup));
  const enriched = groupLifters.map(l => ({
    lifter: l,
    stats: computeLifterStats(l, s.settings.formula)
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
  const plateInfo = active ? calculatePlateLoad(active.weight, s.settings) : null;
  const isDL = s.currentDiscipline === 'DL';
  const totalCols = isDL ? 19 : 18;

  const renderCells = (lifter, discKey, arr, statuses) => {
    return [0, 1, 2].map(idx => {
      const val = arr[idx] || 0;
      const st = statuses[idx];
      const isCurrent = active && active.lifterId === lifter.id && active.discipline === discKey && active.round === idx;
      const isReliftEnd = Boolean(lifter.reliftAtEnd?.[`${discKey}${idx}`] && st === 'pending');
      const cls = [
        'attempt-cell',
        st === 'good' ? 'cell-good' : '',
        st === 'bad' ? 'cell-bad' : '',
        st === 'skip' ? 'cell-skip' : '',
        isCurrent ? 'cell-active' : ''
      ].filter(Boolean).join(' ');

      const label = st === 'skip'
        ? 'PASS'
        : (val > 0 ? `${val.toFixed(1)}${isReliftEnd ? ' ↺' : ''}` : '-');

      return `<td class="${cls}" data-edit-attempt="${lifter.id}:${discKey}:${idx}" title="Klik for hurtig-handlinger (Ny chance, Pass, Ny vægt, Good/No lift)">${label}</td>`;
    }).join('');
  };

  let tableRowsHtml = '';
  for (const [wc, items] of byClass.entries()) {
    tableRowsHtml += `<tr class="wc-row"><td colspan="${totalCols}">${wc}</td></tr>`;
    for (const { lifter, stats, rank, forecastRank } of items) {
      const isActiveLifter = active && active.lifterId === lifter.id;
      const dl3Rules = isDL ? getDL3ChangeConstraints(lifter, groupLifters, active, s.barLoaded) : null;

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

  const refStatus = (pos, label) => {
    if (revealed && revealed.lights?.[pos]) {
      const isGood = revealed.lights[pos].decision === 'good';
      return `<span class="ref-pill ${isGood ? 'ref-light-white' : 'ref-light-red'}">${label}: ${isGood ? '⚪ HVID' : '🔴 RØD'}</span>`;
    }
    const r = s.referees[pos];
    const voted = Boolean(r?.decision);
    return `<span class="ref-pill ${voted ? 'ref-voted' : ''}">${label}: ${voted ? 'Låst ✓' : 'Venter…'}</span>`;
  };

  container.innerHTML = `
    <div class="admin-layout">
      <div class="control-strip card">
        <div class="control-strip-top">
          <div class="control-group">
            <label>Gruppe</label>
            <select id="adm-group">
              ${groups.map(g => `<option value="${g}" ${Number(s.currentGroup) === g ? 'selected' : ''}>Gruppe 0${g} (${s.lifters.filter(l => Number(l.group) === g).length})</option>`).join('')}
            </select>
          </div>

          <div class="control-group">
            <label>Disciplin</label>
            <select id="adm-disc">
              <option value="SQ" ${s.currentDiscipline === 'SQ' ? 'selected' : ''}>Squat (SQ)</option>
              <option value="BP" ${s.currentDiscipline === 'BP' ? 'selected' : ''}>Bænkpres (BP)</option>
              <option value="DL" ${s.currentDiscipline === 'DL' ? 'selected' : ''}>Dødløft (DL)</option>
            </select>
          </div>

          <div class="action-buttons">
            <button class="btn btn-primary" id="btn-bar-loaded">🔔 Stang klar (B)</button>
            <button class="btn btn-good" id="btn-good-lift">✓ Good lift (G)</button>
            <button class="btn btn-bad" id="btn-no-lift">✕ No lift (N)</button>
            <button class="btn btn-outline" id="btn-reset-lift">↺ Reset ur (R)</button>
          </div>

          <div class="ref-status-row">
            ${refStatus('left', 'Venstre')}
            ${refStatus('chief', 'Hoveddommer')}
            ${refStatus('right', 'Højre')}
          </div>
        </div>

        ${revealed ? `
          <div class="reveal-admin-bar">
            <span>Viser dommerlys på projektor (${Math.max(1, Math.ceil((revealed.expiresAt - Date.now()) / 1000))}s): <strong>${revealed.lifterName} (${revealed.weight.toFixed(1)} kg)</strong></span>
            <span class="muted">Næste klar på stangen: ${active ? `${active.lifter.name} (${active.weight.toFixed(1)} kg)` : 'Gruppe færdig'}</span>
          </div>
        ` : ''}

        <div class="active-banner">
          ${active ? `
            <div class="active-main">
              <span class="badge-live">${s.barLoaded ? `STANG KLAR (${timerSec ?? 60}s)` : 'NÆSTE PÅ PLATFORMEN'}</span>
              <h2>${active.lifter.name} — <strong>${active.weight.toFixed(1)} kg</strong> <span class="muted">(${active.discipline}${active.attemptNumber}${active.isReliftEnd ? ' • OMLØFT SIDST' : ''})</span></h2>
              <span class="plate-hint">Skiver pr. side: <strong>${plateInfo.groupedText}</strong></span>
            </div>
            <div class="ondeck-box">
              ${onDeck ? `Derefter: <strong>${onDeck.lifter.name}</strong> (${onDeck.weight.toFixed(1)} kg)` : 'Sidste løft i gruppen'}
            </div>
          ` : `<div class="active-main"><h2>Alle løft i Gruppe 0${s.currentGroup} (${s.currentDiscipline}) er gennemført!</h2></div>`}
        </div>

        <div class="shortcut-hint">
          Genvejstaster: <kbd>B</kbd> Stang klar &nbsp;|&nbsp; <kbd>G</kbd> Good lift &nbsp;|&nbsp; <kbd>N</kbd> No lift &nbsp;|&nbsp; <kbd>R</kbd> Reset &nbsp;|&nbsp; <kbd>Q</kbd>/<kbd>E</kbd> Forrige/Næste gruppe &nbsp;|&nbsp; <strong>Klik på et løft i tabellen</strong> for hurtigt at give ny chance, pass eller rette vægt.
        </div>
      </div>

      <div class="card table-wrapper">
        <table class="results-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Navn</th>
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
            ${tableRowsHtml || `<tr><td colspan="${totalCols}">Ingen løftere i denne gruppe endnu. Gå til "Løftere & Import".</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#adm-group').addEventListener('change', (e) => {
    store.update(st => { st.currentGroup = Number(e.target.value); });
  });

  container.querySelector('#adm-disc').addEventListener('change', (e) => {
    store.update(st => { st.currentDiscipline = e.target.value; });
  });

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

function openAttemptQuickModal(store, lifterId, disc, idx) {
  const lifter = store.state.lifters.find(l => l.id === lifterId);
  if (!lifter) return;
  const arr = disc === 'BP' ? lifter.bp : (disc === 'DL' ? lifter.dl : lifter.sq);
  const statuses = disc === 'BP' ? lifter.bpStatus : (disc === 'DL' ? lifter.dlStatus : lifter.sqStatus);
  const currentWeight = Number(arr[idx]) || (idx > 0 ? Number(arr[idx - 1]) || 25 : 25);
  const currentStatus = statuses[idx];

  const statusLabels = {
    pending: 'Afventer (Pending)',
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
          <input type="number" step="2.5" id="qm-weight" value="${currentWeight}" />
          <button type="button" class="btn btn-outline" data-step="2.5">+2,5</button>
          <button type="button" class="btn btn-outline" data-step="5">+5</button>
          <button type="button" class="btn btn-primary" data-qaction="weight-only">Gem kun vægt</button>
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
  const groupLifters = s.lifters.filter(l => Number(l.group) === Number(s.currentGroup));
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
