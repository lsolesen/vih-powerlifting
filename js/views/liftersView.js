import { parseVIHSpreadsheet, createLifter, SAMPLE_VIH_TSV } from '../logic/importer.js';

let selectedGroupFilter = 'ALL';

export function renderLiftersView(container, store) {
  const s = store.state;
  const groups = store.getGroups();

  const filtered = s.lifters
    .filter(l => selectedGroupFilter === 'ALL' || Number(l.group) === Number(selectedGroupFilter))
    .sort((a, b) => Number(a.group) - Number(b.group) || Number(a.lot) - Number(b.lot));

  container.innerHTML = `
    <div class="lifters-screen">
      <div class="card import-card">
        <div class="import-header">
          <div>
            <h2>Løftere & Lyn-import fra Excel / Google Sheets (${s.lifters.length} løftere)</h2>
            <p class="muted">Markér rækkerne i dit VIH-regneark (inkl. overskrifter), tryk Ctrl+C / Cmd+C og sæt ind herunder.</p>
          </div>
          <div class="import-actions-top">
            <button class="btn btn-primary" id="btn-toggle-import">📋 Indsæt fra Regneark</button>
            <button class="btn btn-outline" id="btn-random-lots">🎲 Lodtræk Lot-numre</button>
            <button class="btn btn-outline" id="btn-add-single">+ Tilføj enkelt løfter</button>
          </div>
        </div>

        <div id="import-drawer" class="import-drawer hidden">
          <textarea id="tsv-input" rows="7" placeholder="Sæt rækker ind direkte fra dit regneark (Fornavn, Efternavn, Elevnumr, Køn, Deltager, Squat start, Bænkpres start, Dødløft start, Kropsvægt, Hjælpere, Kommentar, Gruppe)..."></textarea>
          <div class="import-drawer-controls">
            <label><input type="checkbox" id="imp-replace" checked /> Erstat eksisterende løfterliste (ellers tilføjes de i bunden)</label>
            <div class="btn-row">
              <button class="btn btn-outline" id="btn-load-sample">Indsæt VIH eksempel-ark</button>
              <button class="btn btn-good" id="btn-run-import">✓ Importér løftere nu</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="filter-bar">
          <div class="control-group">
            <label>Filtrér gruppe:</label>
            <select id="lifter-group-filter">
              <option value="ALL" ${selectedGroupFilter === 'ALL' ? 'selected' : ''}>Alle grupper (${s.lifters.length})</option>
              ${groups.map(g => `<option value="${g}" ${Number(selectedGroupFilter) === g ? 'selected' : ''}>Gruppe 0${g}</option>`).join('')}
            </select>
          </div>
          <div id="lifters-autosave-pill" class="autosave-pill">
            ✓ Gemmer automatisk i realtid
          </div>
        </div>

        <div class="table-wrapper">
          <table class="results-table lifters-edit-table">
            <thead>
              <tr>
                <th>Navn</th>
                <th>Lot</th>
                <th>Køn</th>
                <th>Kropsvægt</th>
                <th>Rack SQ</th>
                <th>Rack BP</th>
                <th>SQ1</th>
                <th>BP1</th>
                <th>DL1</th>
                <th>Gruppe</th>
                <th>Slet</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length > 0 ? filtered.map(l => `
                <tr data-lifter-row="${l.id}">
                  <td><input type="text" class="tbl-inp inp-name" data-field="name" value="${escapeAttr(l.name)}" /></td>
                  <td><input type="number" class="tbl-inp inp-xs inp-lot" data-field="lot" value="${l.lot}" /></td>
                  <td>
                    <select class="tbl-inp inp-xs inp-sex" data-field="sex">
                      <option value="F" ${l.sex === 'F' ? 'selected' : ''}>K (Female)</option>
                      <option value="M" ${l.sex === 'M' ? 'selected' : ''}>M (Male)</option>
                    </select>
                  </td>
                  <td><input type="number" step="0.1" class="tbl-inp inp-sm inp-bw" data-field="bw" value="${l.bw || ''}" placeholder="Vej ind" /></td>
                  <td><input type="text" class="tbl-inp inp-xs inp-racksq" data-field="rackSQ" value="${escapeAttr(l.rackSQ || '')}" /></td>
                  <td><input type="text" class="tbl-inp inp-xs inp-rackbp" data-field="rackBP" value="${escapeAttr(l.rackBP || '')}" /></td>
                  <td><input type="number" step="2.5" class="tbl-inp inp-sm inp-sq1" data-field="sq1" value="${l.sq[0] || 0}" /></td>
                  <td><input type="number" step="2.5" class="tbl-inp inp-sm inp-bp1" data-field="bp1" value="${l.bp[0] || 0}" /></td>
                  <td><input type="number" step="2.5" class="tbl-inp inp-sm inp-dl1" data-field="dl1" value="${l.dl[0] || 0}" /></td>
                  <td><input type="number" min="1" max="12" class="tbl-inp inp-xs inp-group" data-field="group" value="${l.group}" /></td>
                  <td><button class="btn btn-outline btn-sm text-danger" data-del-lifter="${l.id}" title="Slet løfter">✕</button></td>
                </tr>
              `).join('') : `
                <tr><td colspan="11" class="muted" style="padding:1.5rem">Ingen løftere endnu — klik på "📋 Indsæt fra Regneark" eller "+ Tilføj enkelt løfter" herover.</td></tr>
              `}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const autosavePill = container.querySelector('#lifters-autosave-pill');
  let pillTimer = null;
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
        group: selectedGroupFilter !== 'ALL' ? Number(selectedGroupFilter) : (st.currentGroup || 1),
        lot: st.lifters.length + 1
      }));
    });
    renderLiftersView(container, store);
  };

  container.querySelector('#lifter-group-filter').onchange = (e) => {
    selectedGroupFilter = e.target.value;
    e.target.blur();
    renderLiftersView(container, store);
  };

  // Realtime auto-save ved ethvert tastetryk / skift i tabellens input- og select-felter!
  const applyRowFieldChange = (lifterId, field, rawValue) => {
    store.updateRealtime(st => {
      const l = st.lifters.find(x => x.id === lifterId);
      if (!l) return;

      const parseNum = (v) => parseFloat(String(v).replace(',', '.')) || 0;

      switch (field) {
        case 'name':
          if (String(rawValue).trim()) l.name = String(rawValue).trim();
          break;
        case 'lot':
          l.lot = Math.max(1, parseInt(rawValue, 10) || 1);
          break;
        case 'sex':
          l.sex = rawValue === 'F' ? 'F' : 'M';
          break;
        case 'bw':
          l.bw = Math.max(0, parseNum(rawValue));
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
    flashSavedIndicator();
  };

  container.querySelectorAll('[data-lifter-row]').forEach(tr => {
    const lifterId = tr.dataset.lifterRow;
    tr.querySelectorAll('[data-field]').forEach(el => {
      const evtName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evtName, () => {
        applyRowFieldChange(lifterId, el.dataset.field, el.value);
      });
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
