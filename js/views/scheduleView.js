import { generateDefaultSchedule } from '../store.js';
import {
  getTimesheetConfig,
  computeTimesheetAnalysis,
  formatMinutesToClock,
  recalculateScheduleTimesInPlace
} from '../logic/timesheet.js';

let activeScheduleSubTab = 'editor'; // 'editor' | 'timesheet'

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderScheduleView(container, store, options = {}) {
  if (options.subTab && ['editor', 'timesheet'].includes(options.subTab)) {
    activeScheduleSubTab = options.subTab;
  }

  const s = store.state;
  const isProjShowingSchedule = s.projectorMode === 'schedule';
  const analysis = computeTimesheetAnalysis(s);

  container.innerHTML = `
    <div class="schedule-screen">
      <div class="setup-subtabs-bar card">
        <div class="setup-subtabs-left">
          <button type="button" class="setup-subtab-btn ${activeScheduleSubTab === 'editor' ? 'active' : ''}" data-schtab="editor">
            📅 Program & Rækkefølge
          </button>
          <button type="button" class="setup-subtab-btn ${activeScheduleSubTab === 'timesheet' ? 'active' : ''}" data-schtab="timesheet">
            ⏱️ Timesheet & Tidsanalyse
            ${analysis.warningsCount > 0
              ? `<span class="ts-warn-pill" title="${analysis.warningsCount} punkt(er) i programmet har for lidt tid ift. antal løftere">⚠️ ${analysis.warningsCount}</span>`
              : `<span class="ts-ok-pill" title="Tidsplanen hænger sammen">✓</span>`
            }
          </button>
        </div>

        <div class="btn-row">
          <button type="button" class="btn ${isProjShowingSchedule ? 'btn-good' : 'btn-outline'} btn-sm" id="btn-toggle-proj-sch">
            📽️ ${isProjShowingSchedule ? 'Program vises på projektor ✓' : 'Vis program på projektor'}
          </button>
        </div>
      </div>

      <div id="schedule-subtab-body"></div>
    </div>
  `;

  container.querySelectorAll('[data-schtab]').forEach(btn => {
    btn.onclick = () => {
      activeScheduleSubTab = btn.dataset.schtab;
      renderScheduleView(container, store);
    };
  });

  container.querySelector('#btn-toggle-proj-sch').onclick = () => {
    store.setProjectorMode(isProjShowingSchedule ? 'competition' : 'schedule');
    renderScheduleView(container, store);
  };

  const slot = container.querySelector('#schedule-subtab-body');
  if (activeScheduleSubTab === 'timesheet') {
    renderTimesheetSubTab(slot, store, analysis, () => renderScheduleView(container, store));
  } else {
    renderProgramEditorSubTab(slot, store, analysis, () => renderScheduleView(container, store));
  }
}

function renderProgramEditorSubTab(slot, store, analysis, rerender) {
  const s = store.state;
  const groups = store.getGroups();
  const scheduleList = s.schedule || [];
  const rowAnalysisByIdx = new Map(analysis.rows.map(r => [r.idx, r]));

  slot.innerHTML = `
    <div class="card schedule-builder-card">
      <div class="card-head-flex">
        <div>
          <h2>📅 Dagens Program (${escapeAttr(s.meetName)})</h2>
          <p class="muted" style="margin:0.2rem 0 0">
            Træk i håndtaget (<strong>⠿</strong>) for at ændre rækkefølgen. Overståede punkter skjules automatisk på projektoren.
          </p>
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-outline btn-sm" id="btn-auto-calc-times" title="Opdatér klokkeslæt ud fra løfterantal + dine standarder i Timesheet">
            ⏱️ Beregn tider ud fra løftere
          </button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-gen-schedule" title="Indlæs standardprogrammet fra koden">
            ↺ Nulstil til standardprogram
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-add-sch-item">+ Tilføj punkt</button>
        </div>
      </div>

      <div class="schedule-editor-list mt-sm" id="schedule-dnd-list">
        ${scheduleList.length > 0 ? scheduleList.map((item, idx) => {
          const isPast = store.isScheduleItemPast(item, idx, scheduleList);
          const isActiveItem = !isPast && (s.activeScheduleId === item.id || idx === store.getEffectiveActiveScheduleIndex(scheduleList));
          const linkedCount = Array.isArray(item.groups)
            ? s.lifters.filter(l => item.groups.map(Number).includes(Number(l.group))).length
            : 0;
          const rInfo = rowAnalysisByIdx.get(idx);

          return `
            <div class="sch-edit-row ${isActiveItem ? 'sch-row-current' : ''} ${isPast ? 'sch-row-past' : ''}" data-sch-idx="${idx}">
              <span class="sch-drag-handle" title="Træk for at flytte op eller ned" aria-label="Træk række">⠿</span>

              <input type="text" class="tbl-inp inp-xs sch-inp-time" value="${escapeAttr(item.time || '')}" placeholder="10:00" title="Planlagt starttidspunkt" />

              <select class="tbl-inp sch-inp-type">
                <option value="break" ${item.type === 'break' ? 'selected' : ''}>🕒 Pause / Info</option>
                <option value="weighin" ${item.type === 'weighin' ? 'selected' : ''}>⚖️ Weigh-in</option>
                <option value="lift" ${item.type === 'lift' ? 'selected' : ''}>🏋️ Løftegruppe</option>
              </select>

              <div class="sch-title-with-hint">
                <input type="text" class="tbl-inp sch-inp-title" value="${escapeAttr(item.title || '')}" placeholder="Titel (fx Bænkpres G1)" />
                ${rInfo?.scheduleGapWarning ? `<span class="sch-inline-warn" title="Tjek Timesheet-fanen">⚠️ ${escapeAttr(rInfo.scheduleGapWarning)}</span>` : ''}
              </div>

              ${item.type === 'lift' ? `
                <select class="tbl-inp inp-sm sch-inp-disc" title="Koblet disciplin">
                  <option value="SQ" ${item.discipline === 'SQ' ? 'selected' : ''}>Squat</option>
                  <option value="BP" ${item.discipline === 'BP' ? 'selected' : ''}>Bænk</option>
                  <option value="DL" ${item.discipline === 'DL' ? 'selected' : ''}>Dødløft</option>
                </select>
              ` : '<span></span>'}

              ${item.type === 'lift' || item.type === 'weighin' ? `
                <div class="sch-group-toggles" title="Vælg hvilke grupper dette punkt omfatter">
                  ${groups.map(g => {
                    const checked = Array.isArray(item.groups) && item.groups.map(Number).includes(Number(g));
                    return `
                      <button type="button" class="sch-grp-chip ${checked ? 'chip-on' : ''}" data-toggle-grp="${idx}:${g}">
                        G${g}
                      </button>
                    `;
                  }).join('')}
                  <span class="muted sch-count-hint">(${linkedCount})</span>
                </div>
              ` : '<span class="muted" style="font-size:0.8rem">—</span>'}

              <div class="sch-row-actions">
                <button type="button" class="btn ${item.done ? 'btn-good' : 'btn-outline'} btn-xs" data-sch-done="${item.id}" title="${item.done ? 'Punktet er markeret overstået — klik for at vise igen' : 'Markér punkt som overstået (skjules på projektor)'}">
                  ${item.done ? '✓ Færdig' : '✓'}
                </button>
                <button type="button" class="btn ${isActiveItem ? 'btn-primary' : 'btn-outline'} btn-xs" data-sch-activate="${item.id}" title="Aktivér dette punkt nu">
                  ${isActiveItem ? '● Aktiv' : '▶ Start'}
                </button>
                <button type="button" class="btn btn-outline btn-xs text-danger" data-sch-del="${idx}" title="Slet punkt">✕</button>
              </div>
            </div>
          `;
        }).join('') : `
          <div class="muted p-sm">Ingen punkter i programmet endnu. Klik "+ Tilføj punkt" eller "↺ Nulstil til standardprogram".</div>
        `}
      </div>
    </div>
  `;

  slot.querySelector('#btn-auto-calc-times').onclick = () => {
    const cfg = getTimesheetConfig(s);
    if (!confirm(`Vil du opdatere klokkeslættene i programmet ud fra første punkts starttid (${scheduleList[0]?.time || '09:00'}), antal løftere i grupperne, ${cfg.secSQ}/${cfg.secBP}/${cfg.secDL} sek. pr. løft, ${cfg.groupBreakMin} min mellem grupper og ${cfg.discBreakMin} min ved disciplinskift?`)) {
      return;
    }
    store.update(s2 => {
      recalculateScheduleTimesInPlace(s2.schedule, s2.lifters, getTimesheetConfig(s2));
    });
    rerender();
  };

  slot.querySelector('#btn-gen-schedule').onclick = () => {
    if (!confirm('Vil du erstatte programlisten med standardprogrammet?')) return;
    store.update(s2 => {
      s2.schedule = generateDefaultSchedule(groups);
      s2.activeScheduleId = null;
    });
    rerender();
  };

  slot.querySelector('#btn-add-sch-item').onclick = () => {
    store.update(s2 => {
      s2.schedule.push({
        id: 'sch_' + Date.now(),
        time: '12:00',
        type: 'lift',
        title: 'Nyt programpunkt',
        discipline: 'SQ',
        groups: [1]
      });
    });
    rerender();
  };

  let draggedIdx = null;
  const rows = Array.from(slot.querySelectorAll('[data-sch-idx]'));

  rows.forEach(row => {
    const idx = Number(row.dataset.schIdx);
    const handle = row.querySelector('.sch-drag-handle');

    handle.addEventListener('pointerdown', () => { row.setAttribute('draggable', 'true'); });
    handle.addEventListener('pointerup', () => { row.removeAttribute('draggable'); });

    row.addEventListener('dragstart', (e) => {
      draggedIdx = idx;
      row.classList.add('sch-dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', String(idx)); } catch (_) {}
    });

    row.addEventListener('dragend', () => {
      draggedIdx = null;
      row.removeAttribute('draggable');
      rows.forEach(r => r.classList.remove('sch-dragging', 'sch-drop-above', 'sch-drop-below'));
    });

    row.addEventListener('dragover', (e) => {
      if (draggedIdx === null || draggedIdx === idx) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const rect = row.getBoundingClientRect();
      const dropBelow = e.clientY >= rect.top + rect.height / 2;
      row.classList.toggle('sch-drop-above', !dropBelow);
      row.classList.toggle('sch-drop-below', dropBelow);
    });

    row.addEventListener('dragleave', () => {
      row.classList.remove('sch-drop-above', 'sch-drop-below');
    });

    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('sch-drop-above', 'sch-drop-below');
      if (draggedIdx === null || draggedIdx === idx) return;

      const rect = row.getBoundingClientRect();
      const dropBelow = e.clientY >= rect.top + rect.height / 2;

      store.update(s2 => {
        const list = s2.schedule;
        const [moved] = list.splice(draggedIdx, 1);
        let targetIdx = list.indexOf(scheduleList[idx]);
        if (targetIdx === -1) targetIdx = idx;
        if (dropBelow) targetIdx += 1;
        list.splice(targetIdx, 0, moved);
      });
      draggedIdx = null;
      rerender();
    });

    row.querySelector('.sch-inp-time')?.addEventListener('input', (e) => {
      store.updateRealtime(s2 => { s2.schedule[idx].time = e.target.value; });
    });
    row.querySelector('.sch-inp-title')?.addEventListener('input', (e) => {
      store.updateRealtime(s2 => { s2.schedule[idx].title = e.target.value; });
    });
    row.querySelector('.sch-inp-type')?.addEventListener('change', (e) => {
      e.target.blur();
      store.update(s2 => {
        const item = s2.schedule[idx];
        item.type = e.target.value;
        if (item.type === 'lift') {
          item.discipline = item.discipline || 'SQ';
          if (!item.groups?.length) item.groups = [1];
        } else if (item.type === 'weighin') {
          if (!item.groups?.length) item.groups = [...groups];
        } else {
          item.groups = [];
        }
      });
      rerender();
    });
    row.querySelector('.sch-inp-disc')?.addEventListener('change', (e) => {
      e.target.blur();
      store.update(s2 => { s2.schedule[idx].discipline = e.target.value; });
    });
  });

  slot.querySelectorAll('[data-toggle-grp]').forEach(chip => {
    chip.onclick = () => {
      const [idxStr, gStr] = chip.dataset.toggleGrp.split(':');
      const idx = Number(idxStr);
      const g = Number(gStr);
      store.update(s2 => {
        const item = s2.schedule[idx];
        if (!Array.isArray(item.groups)) item.groups = [];
        if (item.type === 'lift') {
          item.groups = [g];
        } else {
          if (item.groups.map(Number).includes(g)) {
            item.groups = item.groups.filter(x => Number(x) !== g);
          } else {
            item.groups = [...item.groups, g].sort((a, b) => a - b);
          }
        }
      });
      rerender();
    };
  });

  slot.querySelectorAll('[data-sch-done]').forEach(btn => {
    btn.onclick = () => {
      store.toggleScheduleItemDone(btn.dataset.schDone);
      rerender();
    };
  });

  slot.querySelectorAll('[data-sch-activate]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.schActivate;
      store.update(s2 => {
        const found = (s2.schedule || []).find(x => x.id === id);
        if (found) found.done = false;
      });
      store.activateScheduleItem(id);
      rerender();
    };
  });

  slot.querySelectorAll('[data-sch-del]').forEach(btn => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.schDel);
      store.update(s2 => { s2.schedule.splice(idx, 1); });
      rerender();
    };
  });
}

function renderTimesheetSubTab(slot, store, analysis, rerender) {
  const { cfg, rows, activeLiftRow, nextUpcomingLiftRow, warningsCount } = analysis;
  const lastRow = rows[rows.length - 1] || null;

  const fmtDiff = (diffMin) => {
    if (diffMin === null || diffMin === undefined) return '<span class="muted">—</span>';
    if (diffMin === 0) return '<span class="ts-diff-even">På tid (0 min)</span>';
    if (diffMin < 0) return `<span class="ts-diff-ahead">${diffMin} min</span>`;
    return `<span class="ts-diff-behind">+${diffMin} min</span>`;
  };

  slot.innerHTML = `
    <div class="timesheet-layout">
      <!-- Nøgletals-kort øverst: Program-realisme + Aktiv gruppe + Projected start på næste gruppe -->
      <div class="ts-kpi-grid">
        <div class="card ts-kpi-card ${warningsCount > 0 ? 'kpi-warn' : 'kpi-good'}">
          <span class="metric-label">Program-tjek (Sandsynlighed)</span>
          <strong class="ts-kpi-big">
            ${warningsCount > 0 ? `⚠️ ${warningsCount} stram${warningsCount === 1 ? 't skift' : 'me skift'}` : '✓ Tidsplan er realistisk'}
          </strong>
          <small class="muted">
            ${warningsCount > 0
              ? 'Nogle punkter har kortere tid end antal løft + skiftepause kræver.'
              : `Alle punkter har plads til løft + ${cfg.groupBreakMin}/${cfg.discBreakMin} min pause.`
            }
          </small>
        </div>

        <div class="card ts-kpi-card">
          <span class="metric-label">Igangværende gruppe</span>
          <strong class="ts-kpi-big">
            ${activeLiftRow
              ? `${escapeAttr(activeLiftRow.item.title)} (${activeLiftRow.remainingLifts} løft tilbage)`
              : 'Ingen aktiv gruppe i gang'
            }
          </strong>
          <small class="muted">
            ${activeLiftRow
              ? `Forventet færdig kl. ${formatMinutesToClock(activeLiftRow.actualOrProjEndMin)}* ${activeLiftRow.actualSecPerLift ? `• Tempo: ${activeLiftRow.actualSecPerLift}s/løft` : ''}`
              : 'Starter automatisk måling ved første Stang klar / bedømte løft.'
            }
          </small>
        </div>

        <div class="card ts-kpi-card kpi-highlight">
          <span class="metric-label">Projected start — Næste gruppe</span>
          <strong class="ts-kpi-big">
            ${nextUpcomingLiftRow
              ? `Kl. ${formatMinutesToClock(nextUpcomingLiftRow.actualOrProjStartMin)}* — ${escapeAttr(nextUpcomingLiftRow.item.title)}`
              : (lastRow ? `Forventet sluttid: kl. ${formatMinutesToClock(lastRow.actualOrProjEndMin ?? lastRow.projEndMin)}*` : '—')
            }
          </strong>
          <small class="muted">
            ${nextUpcomingLiftRow
              ? `Planlagt i program: kl. ${escapeAttr(nextUpcomingLiftRow.item.time || '—')} (${nextUpcomingLiftRow.diffMin > 0 ? `+${nextUpcomingLiftRow.diffMin} min efter plan` : (nextUpcomingLiftRow.diffMin < 0 ? `${nextUpcomingLiftRow.diffMin} min før plan` : 'præcis på tid')})`
              : ' Alle løftegrupper er sat i gang eller afsluttet.'
            }
          </small>
        </div>
      </div>

      <!-- Indstillings-bjælke for Timesheet-parametre (60s pr. løft, 5m gruppepause, 10m disciplinpause) -->
      <div class="card ts-settings-card">
        <div class="ts-settings-flex">
          <div class="control-group">
            <label>Squat (sek/løft)</label>
            <input type="number" min="15" max="300" step="5" class="tbl-inp inp-xs" id="ts-sec-sq" value="${cfg.secSQ}" />
          </div>
          <div class="control-group">
            <label>Bænkpres (sek/løft)</label>
            <input type="number" min="15" max="300" step="5" class="tbl-inp inp-xs" id="ts-sec-bp" value="${cfg.secBP}" />
          </div>
          <div class="control-group">
            <label>Dødløft (sek/løft)</label>
            <input type="number" min="15" max="300" step="5" class="tbl-inp inp-xs" id="ts-sec-dl" value="${cfg.secDL}" />
          </div>
          <div class="control-group">
            <label>Mellem grupper (min)</label>
            <input type="number" min="0" max="60" class="tbl-inp inp-xs" id="ts-brk-grp" value="${cfg.groupBreakMin}" />
          </div>
          <div class="control-group">
            <label>Disciplinskift (min)</label>
            <input type="number" min="0" max="90" class="tbl-inp inp-xs" id="ts-brk-disc" value="${cfg.discBreakMin}" />
          </div>

          <div class="ts-settings-actions">
            <button type="button" class="btn btn-primary btn-sm" id="btn-ts-apply-to-schedule" title="Opdatér alle klokkeslæt i programmet ud fra disse tal og første punkts starttid">
              ✨ Brug beregnede tider i Program
            </button>
            <button type="button" class="btn btn-outline btn-xs text-danger" id="btn-ts-reset-log" title="Nulstil målte tidsstempler (fx efter en testrunde)">
              ↺ Nulstil tidsmåling
            </button>
          </div>
        </div>
      </div>

      <!-- Selve Timesheet-tabellen (inspireret af PowerliftingLive, men langt mere overskuelig!) -->
      <div class="card table-wrapper">
        <table class="results-table timesheet-table">
          <thead>
            <tr>
              <th class="name-col">Programpunkt</th>
              <th>Løftere / Løft</th>
              <th>Plan Start</th>
              <th>Plan Slut</th>
              <th>Program-tjek</th>
              <th>Faktisk / Beregnet*</th>
              <th>Sek. pr. løft</th>
              <th>Mangler løft</th>
              <th>Forskel</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              if (!r.isLift) {
                return `
                  <tr class="ts-nonlift-row">
                    <td class="name-col">
                      <strong>${r.item.type === 'weighin' ? '⚖️ ' : '🕒 '}${escapeAttr(r.item.title)}</strong>
                    </td>
                    <td class="muted">—</td>
                    <td><strong>${escapeAttr(r.item.time || '—')}</strong></td>
                    <td class="muted">${formatMinutesToClock(r.plannedEndMin)}</td>
                    <td class="muted">${r.allocatedWindow} min afsat</td>
                    <td class="muted"><em>${formatMinutesToClock(r.projStartMin)} – ${formatMinutesToClock(r.projEndMin)}*</em></td>
                    <td class="muted">—</td>
                    <td class="muted">—</td>
                    <td class="muted">—</td>
                  </tr>
                `;
              }

              const startStr = `${formatMinutesToClock(r.actualOrProjStartMin)}${r.isProjectedStart ? '*' : ''}`;
              const endStr = `${formatMinutesToClock(r.actualOrProjEndMin)}${r.isProjectedEnd ? '*' : ''}`;
              const rowCls = r.status === 'in_progress'
                ? 'active-lifter-row'
                : (r.status === 'completed' ? 'ts-row-done' : '');

              let checkHtml = '<span class="muted">—</span>';
              if (r.scheduleGapWarning) {
                checkHtml = `<span class="ts-gap-bad">⚠️ ${escapeAttr(r.scheduleGapWarning)}</span>`;
              } else if (r.windowSlackMin !== null) {
                checkHtml = `<span class="ts-gap-ok">✓ OK (${r.windowSlackMin >= 0 ? `+${r.windowSlackMin}m luft` : 'passer'})</span>`;
              } else {
                checkHtml = `<span class="ts-gap-ok">✓ Sidste gruppe</span>`;
              }

              return `
                <tr class="${rowCls}">
                  <td class="name-col">
                    <strong>${escapeAttr(r.item.title)}</strong>
                    ${r.transitionBreakAfter > 0 ? `<small class="muted" style="display:block">+ ${r.transitionBreakAfter} min skiftepause bagefter</small>` : ''}
                  </td>
                  <td>${r.lifterCount} løftere (${r.totalAttempts} løft)</td>
                  <td><strong>${escapeAttr(r.item.time || '—')}</strong></td>
                  <td>${formatMinutesToClock(r.plannedEndMin)}</td>
                  <td>${checkHtml}</td>
                  <td class="ts-calc-col">
                    <span class="${r.isProjectedStart ? 'ts-italic' : 'ts-bold'}">${startStr}</span>
                    –
                    <span class="${r.isProjectedEnd ? 'ts-italic' : 'ts-bold'}">${endStr}</span>
                  </td>
                  <td>
                    ${r.actualSecPerLift
                      ? `<strong>${r.actualSecPerLift} sek</strong>`
                      : `<span class="muted">${r.targetSecPerLift}s (std)</span>`
                    }
                  </td>
                  <td><strong>${r.remainingLifts}</strong></td>
                  <td>${fmtDiff(r.diffMin)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        <div class="shortcut-hint" style="margin-top:0.75rem">
          <strong>*</strong> Kursiv med stjerne angiver <em>beregnet tidspunkt (projected)</em> ud fra løfterantal, skiftepauser og hidtidigt tempo. Grøn forskel (fx <code>-9 min</code>) betyder at I er foran tidsplanen; rød (fx <code>+12 min</code>) betyder forsinket.
        </div>
      </div>
    </div>
  `;

  const saveTsCfg = () => {
    store.updateRealtime(s2 => {
      s2.timesheetConfig = {
        ...getTimesheetConfig(s2),
        secSQ: Math.max(15, parseInt(slot.querySelector('#ts-sec-sq').value, 10) || 60),
        secBP: Math.max(15, parseInt(slot.querySelector('#ts-sec-bp').value, 10) || 60),
        secDL: Math.max(15, parseInt(slot.querySelector('#ts-sec-dl').value, 10) || 60),
        groupBreakMin: Math.max(0, parseInt(slot.querySelector('#ts-brk-grp').value, 10) || 0),
        discBreakMin: Math.max(0, parseInt(slot.querySelector('#ts-brk-disc').value, 10) || 0)
      };
    });
    rerender();
  };

  ['#ts-sec-sq', '#ts-sec-bp', '#ts-sec-dl', '#ts-brk-grp', '#ts-brk-disc'].forEach(sel => {
    slot.querySelector(sel)?.addEventListener('change', saveTsCfg);
  });

  slot.querySelector('#btn-ts-apply-to-schedule').onclick = () => {
    const startClock = store.state.schedule?.[0]?.time || '09:00';
    if (!confirm(`Vil du opdatere klokkeslættene på alle punkter i dit program ud fra starttid kl. ${startClock}, antal løftere og dine valgte tider herover?`)) {
      return;
    }
    store.update(s2 => {
      recalculateScheduleTimesInPlace(s2.schedule, s2.lifters, getTimesheetConfig(s2));
    });
    activeScheduleSubTab = 'editor';
    rerender();
  };

  slot.querySelector('#btn-ts-reset-log').onclick = () => {
    if (!confirm('Vil du nulstille de målte tidsstempler for grupper og løft (selve løft-resultaterne berøres IKKE)?')) return;
    store.update(s2 => {
      s2.timingLog = {};
      for (const l of s2.lifters) {
        delete l.attemptTimestamps;
      }
    });
    rerender();
  };
}
