import { parseVIHSpreadsheet, createLifter, SAMPLE_VIH_TSV } from '../logic/importer.js';
import {
  calculateLifterAge,
  getConfiguredDivisions,
  resolveAutoDivisionFromAge
} from '../logic/formulas.js';

let selectedGroupFilter = 'ALL';
let adminWeighInMode = false;

export function renderLiftersView(container, store) {
  const s = store.state;
  const divisions = getConfiguredDivisions(s.settings);
  const meetDate = s.settings?.meetDate || '';

  const groups = s.lifters.length > 0
    ? Array.from(new Set(s.lifters.map(l => Math.max(1, Number(l.group) || 1)))).sort((a, b) => a - b)
    : store.getGroups();

  if (selectedGroupFilter !== 'ALL' && !groups.includes(Number(selectedGroupFilter))) {
    selectedGroupFilter = 'ALL';
  }

  const filtered = s.lifters
    .filter(l => selectedGroupFilter === 'ALL' || Number(l.group) === Number(selectedGroupFilter))
    .sort((a, b) => Number(a.group) - Number(b.group) || Number(a.lot) - Number(b.lot));

  const weighedCount = filtered.filter(l => l.weighedIn).length;

  container.innerHTML = `
    <div class="lifters-screen">
      <div class="card import-card">
        <div class="import-header">
          <div>
            <h2>Løftere (${s.lifters.length})</h2>
            <p class="muted">
              Alle felter gemmes automatisk i realtid. Køn understøtter <strong>K</strong>, <strong>M</strong> og <strong>Mx</strong>.
              ${s.settings?.forceAllMx ? '<span class="mx-active-inline"> • Alle deltagere køres samlet i Mx under Konkurrenceregler.</span>' : ''}
            </p>
          </div>
          <div class="import-actions-top">
            <button class="btn ${adminWeighInMode ? 'btn-good' : 'btn-outline'}" id="btn-toggle-wi-mode">
              ⚖️ Weigh-in tilstand: ${adminWeighInMode ? 'TIL' : 'FRA'}
            </button>
            <button class="btn btn-primary" id="btn-toggle-import">📋 Indsæt fra Regneark</button>
            <button class="btn btn-outline" id="btn-random-lots">🎲 Lodtræk Lot</button>
            <button class="btn btn-outline" id="btn-add-single">+ Tilføj løfter</button>
          </div>
        </div>

        <div id="import-drawer" class="import-drawer hidden">
          <textarea id="tsv-input" rows="7" placeholder="Sæt rækker ind direkte fra dit regneark (Fornavn, Efternavn, Elevnumr, Køn [K/M/Mx], Deltager, Squat start, Bænkpres start, Dødløft start, Kropsvægt, Fødselsdato [valgfri], Kategori [valgfri], Gruppe)..."></textarea>
          <div class="import-drawer-controls">
            <label><input type="checkbox" id="imp-replace" checked /> Erstat eksisterende løfterliste (ellers tilføjes de i bunden)</label>
            <div class="btn-row">
              <button class="btn btn-outline" id="btn-load-sample">Indsæt VIH eksempel-ark</button>
              <button class="btn btn-good" id="btn-run-import">✓ Importér løftere nu</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card lifters-table-card">
        <div class="filter-bar lifters-pills-bar">
          <div class="lifters-pills-left">
            <div class="wi-bar-center" id="lifter-group-pills">
              <button type="button" class="wi-grp-pill ${selectedGroupFilter === 'ALL' ? 'active' : ''}" data-grp-pill="ALL">
                Alle (${s.lifters.length})
              </button>
              ${groups.map(g => {
                const cnt = s.lifters.filter(l => Number(l.group) === g).length;
                return `
                  <button type="button" class="wi-grp-pill ${Number(selectedGroupFilter) === g ? 'active' : ''}" data-grp-pill="${g}">
                    G${g} (${cnt})
                  </button>
                `;
              }).join('')}
            </div>
            <span class="ref-pill ref-voted" id="lifters-weighed-pill">Klar / Vejet ind: ${weighedCount} / ${filtered.length}</span>
          </div>

          <div id="lifters-autosave-pill" class="autosave-pill">
            ✓ Gemmer automatisk i realtid
          </div>
        </div>

        <div class="table-wrapper">
          <table class="results-table lifters-edit-table lifters-fluid-table ${adminWeighInMode ? 'wi-focus-table' : ''}">
            <thead>
              <tr>
                <th class="col-lft-chk" title="Tjekket ind / Vejet ind">Klar</th>
                <th class="col-lft-name">Navn</th>
                ${!adminWeighInMode ? `
                  <th class="col-lft-tiny">Lot</th>
                  <th class="col-lft-sex" title="K = Kvinder, M = Mænd, Mx = Kønsneutral / Inkluderende">Køn</th>
                  <th class="col-lft-dob" title="Fødselsdato beregner automatisk alder på stævnedagen">Fødselsdato / Alder</th>
                  <th class="col-lft-div" title="Alders-/konkurrencekategori (standard er Senior, eller udregnet automatisk fra fødselsdato)">Kategori</th>
                ` : ''}
                <th class="col-lft-chk" title="Raw / Klassisk styrkeløft uden udstyr (standard)">Raw</th>
                <th class="col-lft-bw" title="Kropsvægt i kg">KV</th>
                <th class="col-lft-rack" title="Rack-højde Squat">Rack SQ</th>
                <th class="col-lft-rack" title="Rack-højde Bænkpres">Rack BP</th>
                <th class="col-lft-lift">SQ1</th>
                <th class="col-lft-lift">BP1</th>
                <th class="col-lft-lift">DL1</th>
                <th class="col-lft-tiny" title="Gruppenummer">Grp</th>
                ${!adminWeighInMode ? '<th class="col-lft-del"></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${filtered.length > 0 ? filtered.map(l => {
                const isRaw = l.raw !== false;
                const calcAge = calculateLifterAge(l, meetDate);
                const autoDiv = resolveAutoDivisionFromAge(calcAge, divisions);
                const explicitDiv = String(l.division || '').trim();
                const allDivChoices = explicitDiv && !divisions.includes(explicitDiv)
                  ? [explicitDiv, ...divisions]
                  : divisions;

                return `
                  <tr data-lifter-row="${l.id}" class="${l.weighedIn ? 'row-weighed-ok' : ''}">
                    <td class="col-lft-chk">
                      <input type="checkbox" class="wi-check-inp" data-field="weighedIn" ${l.weighedIn ? 'checked' : ''} title="Markér som vejet ind og klar" />
                    </td>
                    <td class="name-col col-lft-name">
                      ${adminWeighInMode
                        ? `<strong>${escapeAttr(l.name)}</strong> <span class="muted">(G${l.group})</span>`
                        : `<input type="text" class="tbl-inp lft-fill-inp" data-field="name" value="${escapeAttr(l.name)}" />`
                      }
                    </td>
                    ${!adminWeighInMode ? `
                      <td class="col-lft-tiny"><input type="number" class="tbl-inp lft-fill-inp lft-center" data-field="lot" value="${l.lot}" /></td>
                      <td class="col-lft-sex">
                        <select class="tbl-inp lft-fill-inp" data-field="sex">
                          <option value="F" ${l.sex === 'F' ? 'selected' : ''}>K</option>
                          <option value="M" ${l.sex === 'M' ? 'selected' : ''}>M</option>
                          <option value="Mx" ${l.sex === 'Mx' ? 'selected' : ''}>Mx</option>
                        </select>
                      </td>
                      <td class="col-lft-dob">
                        <div class="dob-cell-wrap">
                          <input type="date" class="tbl-inp lft-dob-inp" data-field="birthDate" value="${escapeAttr(l.birthDate || '')}" />
                          <span class="age-mini-badge ${calcAge !== null ? 'age-has-val' : 'muted'}" data-age-badge>${calcAge !== null ? `${calcAge} år` : '—'}</span>
                        </div>
                      </td>
                      <td class="col-lft-div">
                        <select class="tbl-inp lft-fill-inp" data-field="division">
                          <option value="" ${!explicitDiv ? 'selected' : ''} data-auto-opt>Auto (${escapeAttr(autoDiv)})</option>
                          ${allDivChoices.map(d => `<option value="${escapeAttr(d)}" ${explicitDiv === d ? 'selected' : ''}>${escapeAttr(d)}</option>`).join('')}
                        </select>
                      </td>
                    ` : ''}
                    <td class="col-lft-chk">
                      <input type="checkbox" class="raw-check-inp" data-field="raw" ${isRaw ? 'checked' : ''} title="${isRaw ? 'Raw / Klassisk (standard)' : 'Udstyr / Equipped'}" />
                    </td>
                    <td class="col-lft-bw"><input type="number" step="0.1" class="tbl-inp lft-fill-inp lft-center" data-field="bw" value="${l.bw || ''}" placeholder="—" /></td>
                    <td class="col-lft-rack"><input type="text" class="tbl-inp lft-fill-inp lft-center" data-field="rackSQ" value="${escapeAttr(l.rackSQ || '')}" /></td>
                    <td class="col-lft-rack"><input type="text" class="tbl-inp lft-fill-inp lft-center" data-field="rackBP" value="${escapeAttr(l.rackBP || '')}" /></td>
                    <td class="col-lft-lift"><input type="number" step="2.5" class="tbl-inp lft-fill-inp lft-center" data-field="sq1" value="${l.sq[0] || 0}" /></td>
                    <td class="col-lft-lift"><input type="number" step="2.5" class="tbl-inp lft-fill-inp lft-center" data-field="bp1" value="${l.bp[0] || 0}" /></td>
                    <td class="col-lft-lift"><input type="number" step="2.5" class="tbl-inp lft-fill-inp lft-center" data-field="dl1" value="${l.dl[0] || 0}" /></td>
                    <td class="col-lft-tiny"><input type="number" min="1" max="12" class="tbl-inp lft-fill-inp lft-center" data-field="group" value="${l.group}" /></td>
                    ${!adminWeighInMode ? `<td class="col-lft-del"><button class="btn-icon-del" data-del-lifter="${l.id}" title="Slet løfter">✕</button></td>` : ''}
                  </tr>
                `;
              }).join('') : `
                <tr><td colspan="15" class="muted" style="padding:1.5rem">Ingen løftere endnu — klik på "📋 Indsæt fra Regneark" eller "+ Tilføj løfter" herover.</td></tr>
              `}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const autosavePill = container.querySelector('#lifters-autosave-pill');
  const weighedPill = container.querySelector('#lifters-weighed-pill');
  let pillTimer = null;

  const refreshWeighedCounterDom = () => {
    if (!weighedPill) return;
    const scope = store.state.lifters.filter(l => selectedGroupFilter === 'ALL' || Number(l.group) === Number(selectedGroupFilter));
    const cnt = scope.filter(l => l.weighedIn).length;
    weighedPill.textContent = `Klar / Vejet ind: ${cnt} / ${scope.length}`;
  };

  const flashSavedIndicator = () => {
    if (!autosavePill) return;
    const nowStr = new Date().toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    autosavePill.textContent = `✓ Gemt automatisk (${nowStr})`;
    autosavePill.classList.add('autosave-flashed');
    clearTimeout(pillTimer);
    pillTimer = setTimeout(() => {
      autosavePill.classList.remove('autosave-flashed');
    }, 900);
  };

  container.querySelector('#btn-toggle-wi-mode').onclick = () => {
    adminWeighInMode = !adminWeighInMode;
    renderLiftersView(container, store);
  };

  const drawer = container.querySelector('#import-drawer');
  container.querySelector('#btn-toggle-import').onclick = () => drawer.classList.toggle('hidden');

  container.querySelector('#btn-load-sample').onclick = () => {
    container.querySelector('#tsv-input').value = SAMPLE_VIH_TSV;
  };

  container.querySelector('#btn-run-import').onclick = () => {
    const raw = container.querySelector('#tsv-input').value;
    const parsed = parseVIHSpreadsheet(raw);
    if (parsed.length === 0) {
      alert('Ingen gyldige rækker fundet. Tjek at du har kopieret data ind.');
      return;
    }
    const replace = container.querySelector('#imp-replace').checked;
    store.update(st => {
      st.lifters = replace ? parsed : [...st.lifters, ...parsed];
      st.currentGroup = parsed[0]?.group || 1;
      st.currentDiscipline = 'SQ';
    });
    selectedGroupFilter = 'ALL';
    renderLiftersView(container, store);
  };

  container.querySelector('#btn-random-lots').onclick = () => {
    store.update(st => {
      const pool = st.lifters.map((_, i) => i + 1).sort(() => Math.random() - 0.5);
      st.lifters.forEach((l, i) => { l.lot = pool[i]; });
    });
    renderLiftersView(container, store);
  };

  container.querySelector('#btn-add-single').onclick = () => {
    const name = prompt('Løfterens fulde navn:');
    if (!name) return;
    store.update(st => {
      st.lifters.push(createLifter({
        name,
        raw: true,
        group: selectedGroupFilter !== 'ALL' ? Number(selectedGroupFilter) : (st.currentGroup || 1),
        lot: st.lifters.length + 1
      }));
    });
    renderLiftersView(container, store);
  };

  container.querySelectorAll('[data-grp-pill]').forEach(btn => {
    btn.onclick = () => {
      selectedGroupFilter = btn.dataset.grpPill;
      renderLiftersView(container, store);
    };
  });

  const applyRowFieldChange = (tr, lifterId, field, el) => {
    store.updateRealtime(st => {
      const l = st.lifters.find(x => x.id === lifterId);
      if (!l) return;

      const parseNum = (v) => parseFloat(String(v).replace(',', '.')) || 0;
      const rawValue = el.type === 'checkbox' ? el.checked : el.value;

      switch (field) {
        case 'weighedIn':
          l.weighedIn = Boolean(rawValue);
          tr.classList.toggle('row-weighed-ok', l.weighedIn);
          break;
        case 'raw':
          l.raw = Boolean(rawValue);
          el.title = l.raw ? 'Raw / Klassisk (standard)' : 'Udstyr / Equipped';
          break;
        case 'name':
          if (String(rawValue).trim()) l.name = String(rawValue).trim();
          break;
        case 'lot':
          l.lot = Math.max(1, parseInt(rawValue, 10) || 1);
          break;
        case 'sex':
          l.sex = (rawValue === 'F' || rawValue === 'Mx') ? rawValue : 'M';
          break;
        case 'birthDate': {
          l.birthDate = String(rawValue || '').trim();
          const newAge = calculateLifterAge(l, st.settings?.meetDate);
          const badgeEl = tr.querySelector('[data-age-badge]');
          if (badgeEl) {
            badgeEl.textContent = newAge !== null ? `${newAge} år` : '—';
            badgeEl.classList.toggle('muted', newAge === null);
            badgeEl.classList.toggle('age-has-val', newAge !== null);
          }
          const autoOpt = tr.querySelector('[data-auto-opt]');
          if (autoOpt) {
            const newAutoDiv = resolveAutoDivisionFromAge(newAge, getConfiguredDivisions(st.settings));
            autoOpt.textContent = `Auto (${newAutoDiv})`;
          }
          break;
        }
        case 'division':
          l.division = String(rawValue || '').trim();
          break;
        case 'bw':
          l.bw = Math.max(0, parseNum(rawValue));
          if (l.bw > 0 && !l.weighedIn) {
            l.weighedIn = true;
            const chk = tr.querySelector('[data-field="weighedIn"]');
            if (chk) chk.checked = true;
            tr.classList.add('row-weighed-ok');
          }
          break;
        case 'rackSQ':
          l.rackSQ = String(rawValue).trim();
          break;
        case 'rackBP':
          l.rackBP = String(rawValue).trim();
          break;
        case 'sq1': {
          const v = Math.max(0, parseNum(rawValue));
          l.sq[0] = v;
          if (l.sqStatus[0] === 'skip' && v > 0) l.sqStatus[0] = 'pending';
          if (l.sqStatus[0] === 'pending' && v === 0) l.sqStatus[0] = 'skip';
          break;
        }
        case 'bp1': {
          const v = Math.max(0, parseNum(rawValue));
          l.bp[0] = v;
          if (l.bpStatus[0] === 'skip' && v > 0) l.bpStatus[0] = 'pending';
          if (l.bpStatus[0] === 'pending' && v === 0) l.bpStatus[0] = 'skip';
          break;
        }
        case 'dl1': {
          const v = Math.max(0, parseNum(rawValue));
          l.dl[0] = v;
          if (l.dlStatus[0] === 'skip' && v > 0) l.dlStatus[0] = 'pending';
          if (l.dlStatus[0] === 'pending' && v === 0) l.dlStatus[0] = 'skip';
          break;
        }
        case 'group':
          l.group = Math.max(1, parseInt(rawValue, 10) || 1);
          break;
      }
    });
    refreshWeighedCounterDom();
    flashSavedIndicator();
  };

  container.querySelectorAll('[data-lifter-row]').forEach(tr => {
    const lifterId = tr.dataset.lifterRow;
    tr.querySelectorAll('[data-field]').forEach(el => {
      const evtName = (el.tagName === 'SELECT' || el.type === 'checkbox') ? 'change' : 'input';
      el.addEventListener(evtName, () => {
        applyRowFieldChange(tr, lifterId, el.dataset.field, el);
      });
      if (el.type === 'date') {
        el.addEventListener('change', () => {
          applyRowFieldChange(tr, lifterId, el.dataset.field, el);
        });
      }
      if (el.dataset.field === 'group') {
        el.addEventListener('blur', () => renderLiftersView(container, store));
      }
    });
  });

  container.querySelectorAll('[data-del-lifter]').forEach(btn => {
    btn.onclick = () => {
      if (!confirm('Fjern denne løfter?')) return;
      store.update(st => {
        st.lifters = st.lifters.filter(l => l.id !== btn.dataset.delLifter);
      });
      renderLiftersView(container, store);
    };
  });
}

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
