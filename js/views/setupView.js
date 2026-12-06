import {
  FORMULAS,
  RULE_PRESETS,
  AGE_CORRECTION_MODES,
  getConfiguredDivisions,
  getConfiguredWeightClasses
} from '../logic/formulas.js';
import { DEFAULT_PLATES } from '../logic/plates.js';

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderSetupView(container, store, options = {}) {
  const allowedTabs = ['general', 'rules', 'cloud', 'backup'];
  const activeTab = allowedTabs.includes(options.activeTab) ? options.activeTab : 'general';
  const onSwitchTab = options.onSwitchTab || ((nextTab) => {
    const p = new URLSearchParams(window.location.search);
    p.set('view', 'setup');
    p.set('tab', nextTab);
    window.history.pushState({}, '', `?${p.toString()}`);
    renderSetupView(container, store, { activeTab: nextTab });
  });

  const conn = store.sync.connectionStatus || { state: 'off', message: 'Lokal tilstand' };
  const connDotCls = `subtab-dot-${conn.state || 'off'}`;

  container.innerHTML = `
    <div class="setup-screen">
      <div class="setup-subtabs-bar card">
        <div class="setup-subtabs-left">
          <button type="button" class="setup-subtab-btn ${activeTab === 'general' ? 'active' : ''}" data-setuptab="general">
            ⚙️ Stævne & Udstyr
          </button>
          <button type="button" class="setup-subtab-btn ${activeTab === 'rules' ? 'active' : ''}" data-setuptab="rules">
            📏 Konkurrenceregler
          </button>
          <button type="button" class="setup-subtab-btn ${activeTab === 'cloud' ? 'active' : ''}" data-setuptab="cloud">
            ☁️ Cloud Sync <span class="subtab-status-dot ${connDotCls}"></span>
          </button>
          <button type="button" class="setup-subtab-btn ${activeTab === 'backup' ? 'active' : ''}" data-setuptab="backup">
            💾 Backup & Gendan
          </button>
        </div>
        <span class="autosave-pill" id="setup-autosave-pill">✓ Gemmer automatisk</span>
      </div>

      <div id="setup-tab-body"></div>
    </div>
  `;

  container.querySelectorAll('[data-setuptab]').forEach(btn => {
    btn.onclick = () => onSwitchTab(btn.dataset.setuptab);
  });

  const bodySlot = container.querySelector('#setup-tab-body');
  const flashSetupSaved = () => {
    const pill = container.querySelector('#setup-autosave-pill');
    if (!pill) return;
    pill.textContent = '✓ Gemt!';
    pill.classList.add('autosave-flashed');
    setTimeout(() => {
      if (pill) {
        pill.textContent = '✓ Gemmer automatisk';
        pill.classList.remove('autosave-flashed');
      }
    }, 800);
  };

  const rerenderCurrent = () => renderSetupView(container, store, { activeTab, onSwitchTab });

  if (activeTab === 'rules') {
    renderCompetitionRulesTab(bodySlot, store, flashSetupSaved, rerenderCurrent);
  } else if (activeTab === 'cloud') {
    renderCloudSyncTab(bodySlot, store);
  } else if (activeTab === 'backup') {
    renderBackupTab(bodySlot, store);
  } else {
    renderGeneralAndEquipmentTab(bodySlot, store, flashSetupSaved, rerenderCurrent, () => onSwitchTab('rules'));
  }
}

function renderGeneralAndEquipmentTab(slot, store, flashSetupSaved, rerender, goToRules) {
  const s = store.state;
  const st = s.settings;
  const currentTheme = st.theme === 'light' ? 'light' : 'dark';
  const emptyBarTotal = Number(st.barWeight || 20) + (st.useCollars ? Number(st.collarWeight || 2.5) * 2 : 0);
  const todayIso = new Date().toISOString().slice(0, 10);

  slot.innerHTML = `
    <div class="setup-two-col-layout">
      <div class="setup-stack-col">
        <div class="card">
          <div class="card-head-flex">
            <h2>🏆 Stævneindstillinger</h2>
            <button type="button" class="btn btn-outline btn-xs" id="btn-jump-rules">📏 Vægtklasser & Regler →</button>
          </div>
          <p class="muted" style="margin:0.2rem 0 0.85rem">Navn, dato og pointsystem for det aktuelle stævne.</p>

          <div class="form-row-inline">
            <div>
              <label>Stævnenavn</label>
              <input type="text" id="set-name" value="${escapeAttr(s.meetName)}" />
            </div>
            <div>
              <label title="Bruges til præcis aldersberegning når fødselsdato er indtastet">Stævnedato</label>
              <input type="date" id="set-meet-date" value="${escapeAttr(st.meetDate || todayIso)}" />
            </div>
          </div>

          <div class="form-row">
            <label>Pointsystem (Best Lifter & Point Forecast)</label>
            <select id="set-formula">
              ${Object.entries(FORMULAS).map(([k, f]) => `<option value="${k}" ${st.formula === k ? 'selected' : ''}>${f.name}</option>`).join('')}
            </select>
          </div>

          <div class="form-row" style="margin-bottom:0">
            <label title="Ved officielle Open-stævner (IPF/DSF) bruges ingen alderskorrektion (alle sammenlignes råt på tværs af alder). Ved tværgående Junior/Masters Best Lifter bruges Foster-McCulloch.">
              Alderskorrektion (Junior / Masters)
            </label>
            <select id="set-age-corr">
              ${Object.entries(AGE_CORRECTION_MODES).map(([k, m]) => `<option value="${k}" ${(st.ageCorrection || 'none') === k ? 'selected' : ''}>${m.name}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="card">
          <h2>🎨 Udseende & Projektor-standard</h2>
          <p class="muted" style="margin:0.2rem 0 0.85rem">Styrer farvetema på alle tilkoblede enheder samt standardvisning på storskærmen.</p>

          <div class="form-row">
            <label>Farvetema</label>
            <div class="theme-toggle-group">
              <button type="button" class="theme-toggle-btn ${currentTheme === 'dark' ? 'active' : ''}" data-theme-choice="dark">
                🌙 Dark mode
              </button>
              <button type="button" class="theme-toggle-btn ${currentTheme === 'light' ? 'active' : ''}" data-theme-choice="light">
                ☀️ Light mode
              </button>
            </div>
          </div>

          <div class="form-row">
            <label class="checkbox-card-row">
              <input type="checkbox" id="set-show-bw" ${st.showBodyweightOnPublic ? 'checked' : ''} />
              <span>
                <strong>Vis kropsvægt (KV) på offentlige skærme</strong>
                <small class="muted" style="display:block">Fravalgt som standard af hensyn til privatliv</small>
              </span>
            </label>
          </div>

          <div class="form-row" style="margin-bottom:0">
            <label class="checkbox-card-row">
              <input type="checkbox" id="set-show-wc" ${st.showWeightClassesOnPublic ? 'checked' : ''} />
              <span>
                <strong>Opdel i vægtklasser på projektorskærmen</strong>
                <small class="muted" style="display:block">Fravalgt som standard — viser hele gruppen samlet</small>
              </span>
            </label>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head-flex">
          <h2>🏋️ Stang, Låse & Vægtskiver</h2>
          <button type="button" class="btn btn-outline btn-xs" id="btn-reset-plate-colors">↺ IPF standardfarver</button>
        </div>
        <p class="muted" style="margin:0.2rem 0 0.85rem">Bruges af Bar Loader-skærmen til at beregne og tegne de præcise skiver pr. side.</p>

        <div class="bar-collar-subbox">
          <div class="form-row-inline" style="margin-bottom:0.6rem">
            <div>
              <label class="subbox-lbl">Stangvægt (kg)</label>
              <input type="number" step="2.5" id="set-bar" value="${st.barWeight}" />
            </div>
            <div>
              <label class="subbox-lbl">Lås pr. side (kg)</label>
              <input type="number" step="0.5" id="set-collar" value="${st.collarWeight}" />
            </div>
          </div>
          <label class="bar-collar-chk">
            <input type="checkbox" id="set-use-collars" ${st.useCollars ? 'checked' : ''} />
            <span>Brug konkurrencelåse som standard <strong id="lbl-empty-bar-sum">(Startvægt m. låse = ${String(emptyBarTotal).replace('.', ',')} kg)</strong></span>
          </label>
        </div>

        <table class="plates-config-table">
          <thead><tr><th>Skive (kg)</th><th>Farve</th><th>Antal par på platformen</th></tr></thead>
          <tbody>
            ${st.plates.map((p, idx) => `
              <tr>
                <td><strong>${String(p.weight).replace('.', ',')} kg</strong></td>
                <td>
                  <input type="color" class="plate-color-picker" data-plate-color="${idx}" value="${p.color}" />
                </td>
                <td>
                  <input type="number" min="0" max="25" class="tbl-inp inp-xs" data-plate-idx="${idx}" value="${p.pairs}" />
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  slot.querySelector('#btn-jump-rules')?.addEventListener('click', goToRules);

  slot.querySelectorAll('[data-theme-choice]').forEach(btn => {
    btn.onclick = () => {
      const chosen = btn.dataset.themeChoice === 'light' ? 'light' : 'dark';
      store.update(s2 => { s2.settings.theme = chosen; });
      rerender();
    };
  });

  const saveAllGeneralRealtime = () => {
    store.updateRealtime(s2 => {
      const nameVal = slot.querySelector('#set-name').value.trim();
      if (nameVal) s2.meetName = nameVal;
      s2.settings.meetDate = slot.querySelector('#set-meet-date').value || '';
      s2.settings.formula = slot.querySelector('#set-formula').value;
      s2.settings.ageCorrection = slot.querySelector('#set-age-corr').value || 'none';
      s2.settings.barWeight = parseFloat(slot.querySelector('#set-bar').value) || 20;
      s2.settings.collarWeight = parseFloat(slot.querySelector('#set-collar').value) || 2.5;
      s2.settings.useCollars = slot.querySelector('#set-use-collars').checked;
      s2.settings.showBodyweightOnPublic = slot.querySelector('#set-show-bw').checked;
      s2.settings.showWeightClassesOnPublic = slot.querySelector('#set-show-wc').checked;
    });

    const sumLbl = slot.querySelector('#lbl-empty-bar-sum');
    if (sumLbl) {
      const stNow = store.state.settings;
      const sum = Number(stNow.barWeight || 20) + (stNow.useCollars ? Number(stNow.collarWeight || 2.5) * 2 : 0);
      sumLbl.textContent = stNow.useCollars
        ? `(Startvægt m. låse = ${String(sum).replace('.', ',')} kg)`
        : `(Kun stang uden låse = ${String(sum).replace('.', ',')} kg)`;
    }

    const topSelectOpt = document.querySelector(`#topbar-meet-select option[value="${s.id}"]`);
    if (topSelectOpt) {
      topSelectOpt.textContent = `${store.state.meetName} (${store.state.lifters.length})`;
    }
    flashSetupSaved();
  };

  ['#set-name', '#set-bar', '#set-collar'].forEach(sel => {
    slot.querySelector(sel)?.addEventListener('input', saveAllGeneralRealtime);
  });
  ['#set-meet-date', '#set-formula', '#set-age-corr', '#set-use-collars', '#set-show-bw', '#set-show-wc'].forEach(sel => {
    slot.querySelector(sel)?.addEventListener('change', saveAllGeneralRealtime);
  });

  slot.querySelectorAll('[data-plate-idx]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.dataset.plateIdx);
      store.updateRealtime(s2 => {
        s2.settings.plates[idx].pairs = Math.max(0, parseInt(inp.value, 10) || 0);
      });
      flashSetupSaved();
    });
  });

  slot.querySelectorAll('[data-plate-color]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.dataset.plateColor);
      store.updateRealtime(s2 => {
        s2.settings.plates[idx].color = inp.value;
      });
      flashSetupSaved();
    });
  });

  slot.querySelector('#btn-reset-plate-colors').onclick = () => {
    store.update(s2 => {
      s2.settings.plates.forEach((p, idx) => {
        if (DEFAULT_PLATES[idx]) p.color = DEFAULT_PLATES[idx].color;
      });
    });
    rerender();
  };
}

/**
 * NY FANE: 📏 Konkurrenceregler (Inspireret af OpenLifter — med visuelle chips for Vægtklasser, Kategorier, Mx & Alderskorrektion)
 */
function renderCompetitionRulesTab(slot, store, flashSetupSaved, rerender) {
  const s = store.state;
  const st = s.settings;
  const wc = getConfiguredWeightClasses(st);
  const divisions = getConfiguredDivisions(st);
  const selectedPreset = st.rulesPreset || 'ipf';
  const ageMode = st.ageCorrection || 'none';

  const renderWeightClassChips = (sexKey, title, subtitle) => {
    const list = [...(wc[sexKey] || [])].map(Number).filter(n => n > 0).sort((a, b) => a - b);
    const maxW = list.length > 0 ? list[list.length - 1] : null;
    const fmtKg = (n) => String(n).replace('.', ',');

    return `
      <div class="rules-wc-block">
        <div class="rules-wc-head">
          <div>
            <strong>${title}</strong>
            <span class="muted"> • ${list.length + (maxW ? 1 : 0)} klasser</span>
          </div>
          <small class="muted">${subtitle}</small>
        </div>

        <div class="rules-chips-wrap">
          ${list.map(val => `
            <span class="rule-chip">
              <span>-${fmtKg(val)} kg</span>
              <button type="button" class="chip-del-btn" data-del-wc="${sexKey}:${val}" title="Fjern -${fmtKg(val)} kg">×</button>
            </span>
          `).join('')}
          ${maxW ? `
            <span class="rule-chip chip-shw" title="Super-Heavyweight (+${fmtKg(maxW)} kg) oprettes automatisk over den højeste vægtgrænse">
              +${fmtKg(maxW)} kg (SHW)
            </span>
          ` : ''}

          <div class="chip-inline-adder">
            <input type="number" step="0.5" min="25" max="250" class="chip-add-inp" data-add-wc-inp="${sexKey}" placeholder="+ kg…" />
            <button type="button" class="btn btn-outline btn-xs" data-add-wc-btn="${sexKey}">Tilføj</button>
          </div>
        </div>
      </div>
    `;
  };

  slot.innerHTML = `
    <div class="rules-tab-layout">
      <!-- Top-kort: Hurtig Regel-skabelon (Auto-Fill som i OpenLifter) -->
      <div class="card rules-preset-bar">
        <div>
          <h2 style="margin:0">📏 Konkurrenceregler & Vægtklasser</h2>
          <p class="muted" style="margin:0.2rem 0 0">Vælg et færdigt regelsæt eller tilpas vægtklasser, alderskategorier, Mx og alderskorrektion frit herunder.</p>
        </div>
        <div class="preset-controls-right">
          <select id="rules-preset-select">
            ${Object.entries(RULE_PRESETS).map(([k, p]) => `
              <option value="${k}" ${selectedPreset === k ? 'selected' : ''}>${escapeAttr(p.name)}</option>
            `).join('')}
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="btn-autofill-rules">✨ Indlæs skabelon</button>
        </div>
      </div>

      <div class="setup-two-col-layout">
        <!-- VENSTRE KOLONNE: Pointformel, Alderskorrektion & Mx-opsætning -->
        <div class="setup-stack-col">
          <div class="card">
            <h2>⭐ Best Lifter & Alderskorrektion</h2>
            <p class="muted" style="margin:0.2rem 0 0.9rem">Styrer hvordan point beregnes på tværs af kropsvægt, udstyr (Raw/Eqp) og alder.</p>

            <div class="form-row">
              <label>Best Lifter Pointsystem</label>
              <select id="rules-formula">
                ${Object.entries(FORMULAS).map(([k, f]) => `<option value="${k}" ${st.formula === k ? 'selected' : ''}>${f.name}</option>`).join('')}
              </select>
            </div>

            <div class="form-row">
              <label>Alderskoefficienter (Junior / Masters)</label>
              <select id="rules-age-corr">
                ${Object.entries(AGE_CORRECTION_MODES).map(([k, m]) => `<option value="${k}" ${ageMode === k ? 'selected' : ''}>${m.name}</option>`).join('')}
              </select>
            </div>

            <div class="age-coeff-preview-box">
              <div class="age-preview-title">Eksempler på aktiv faktor (${ageMode === 'none' ? 'Slået fra' : (ageMode === 'mcculloch' ? 'Kun Masters 40+' : 'Foster-McCulloch')}):</div>
              <div class="age-preview-pills">
                <span class="age-prev-pill ${ageMode === 'foster_mcculloch' ? 'pill-active-factor' : ''}">16 år: ×${ageMode === 'foster_mcculloch' ? '1,13' : '1,00'}</span>
                <span class="age-prev-pill ${ageMode === 'foster_mcculloch' ? 'pill-active-factor' : ''}">18 år: ×${ageMode === 'foster_mcculloch' ? '1,06' : '1,00'}</span>
                <span class="age-prev-pill">23–39 år: ×1,00</span>
                <span class="age-prev-pill ${ageMode !== 'none' ? 'pill-active-factor' : ''}">45 år: ×${ageMode !== 'none' ? '1,055' : '1,00'}</span>
                <span class="age-prev-pill ${ageMode !== 'none' ? 'pill-active-factor' : ''}">55 år: ×${ageMode !== 'none' ? '1,225' : '1,00'}</span>
              </div>
              <small class="muted" style="display:block;margin-top:0.4rem">
                Kræver blot at fødselsdato er udfyldt ud for løfteren under <em>Løftere & Import</em>. Uden fødselsdato bruges faktor 1,00 (Senior).
              </small>
            </div>
          </div>

          <div class="card">
            <h2>⚧️ Mx — Kønsneutral & All-Inclusive Kategori</h2>
            <p class="muted" style="margin:0.2rem 0 0.75rem; font-size:0.88rem">
              <strong>Mx</strong> (udtales <em>"Muks"</em>) er en inkluderende kønsneutral kategori — ligesom Mr og Ms.
              Den kan både vælges individuelt for enkelte løftere under <em>Løftere & Import</em>, eller bruges til at lade alle køn konkurrere samlet i én fælles kategori.
            </p>

            <label class="checkbox-card-row">
              <input type="checkbox" id="rules-force-mx" ${st.forceAllMx ? 'checked' : ''} />
              <span>
                <strong>Kør hele stævnet samlet i Mx-kategorien (Alle mod alle)</strong>
                <small class="muted" style="display:block">
                  Når slået til beregnes vægtklasser og point for samtlige deltagere efter Mx-reglerne uden at overskrive løfternes oprindelige K/M-registrering.
                </small>
              </span>
            </label>
          </div>
        </div>

        <!-- HØJRE KOLONNE: Kategorier (Divisions) + Visuelle Vægtklasser for M, K og Mx -->
        <div class="card">
          <h2>⚖️ Kategorier & Vægtklasser</h2>
          <p class="muted" style="margin:0.2rem 0 0.9rem">
            Klik <strong>×</strong> for at fjerne en klasse, eller skriv et tal og tryk <strong>Enter</strong> for at tilføje. Den tungeste <strong>+SHW</strong>-klasse dannes automatisk.
          </p>

          <!-- Divisions / Kategorier -->
          <div class="rules-wc-block">
            <div class="rules-wc-head">
              <div>
                <strong>Alders- & Stævnekategorier (Divisions)</strong>
                <span class="muted"> • Standard: Senior (eller auto ud fra alder)</span>
              </div>
            </div>
            <div class="rules-chips-wrap">
              ${divisions.map(d => `
                <span class="rule-chip chip-division">
                  <span>${escapeAttr(d)}</span>
                  ${divisions.length > 1 ? `<button type="button" class="chip-del-btn" data-del-div="${escapeAttr(d)}" title="Fjern kategori">×</button>` : ''}
                </span>
              `).join('')}
              <div class="chip-inline-adder">
                <input type="text" class="chip-add-inp chip-inp-wide" id="inp-add-div" placeholder="Fx Elev, Lærer, Junior…" />
                <button type="button" class="btn btn-outline btn-xs" id="btn-add-div">Tilføj</button>
              </div>
            </div>
          </div>

          ${renderWeightClassChips('M', 'Mænds Vægtklasser (M)', 'Øvre grænse i kg')}
          ${renderWeightClassChips('F', 'Kvinders Vægtklasser (K)', 'Øvre grænse i kg')}
          ${renderWeightClassChips('Mx', 'Mx Vægtklasser (Kønsneutral / Alle)', 'Øvre grænse i kg')}
        </div>
      </div>
    </div>
  `;

  // Auto-Fill Skabelon
  slot.querySelector('#btn-autofill-rules').onclick = () => {
    const key = slot.querySelector('#rules-preset-select').value;
    const preset = RULE_PRESETS[key] || RULE_PRESETS.ipf;
    store.update(s2 => {
      s2.settings.rulesPreset = key;
      s2.settings.weightClasses = structuredClone(preset.weightClasses);
      s2.settings.divisions = [...preset.divisions];
    });
    flashSetupSaved();
    rerender();
  };

  // Pointformel, Alderskorrektion & Force Mx
  slot.querySelector('#rules-formula').onchange = (e) => {
    store.update(s2 => { s2.settings.formula = e.target.value; });
    flashSetupSaved();
    rerender();
  };

  slot.querySelector('#rules-age-corr').onchange = (e) => {
    store.update(s2 => { s2.settings.ageCorrection = e.target.value; });
    flashSetupSaved();
    rerender();
  };

  slot.querySelector('#rules-force-mx').onchange = (e) => {
    store.update(s2 => { s2.settings.forceAllMx = e.target.checked; });
    flashSetupSaved();
    rerender();
  };

  // Kategorier (Divisions) tilføj / slet
  const addDivisionNow = () => {
    const inp = slot.querySelector('#inp-add-div');
    const val = String(inp?.value || '').trim();
    if (!val) return;
    store.update(s2 => {
      const cur = [...getConfiguredDivisions(s2.settings)];
      if (!cur.some(d => d.toLowerCase() === val.toLowerCase())) {
        cur.push(val);
        s2.settings.divisions = cur;
      }
    });
    flashSetupSaved();
    rerender();
  };

  slot.querySelector('#btn-add-div').onclick = addDivisionNow;
  slot.querySelector('#inp-add-div').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addDivisionNow();
    }
  });

  slot.querySelectorAll('[data-del-div]').forEach(btn => {
    btn.onclick = () => {
      const target = btn.dataset.delDiv;
      store.update(s2 => {
        const cur = getConfiguredDivisions(s2.settings).filter(d => d !== target);
        if (cur.length > 0) s2.settings.divisions = cur;
      });
      flashSetupSaved();
      rerender();
    };
  });

  // Vægtklasser tilføj / slet pr. køn (M, F, Mx)
  const addWeightClassForSex = (sexKey) => {
    const inp = slot.querySelector(`[data-add-wc-inp="${sexKey}"]`);
    const num = parseFloat(String(inp?.value || '').replace(',', '.'));
    if (!num || num <= 20 || num >= 300) return;
    store.update(s2 => {
      const curWc = structuredClone(getConfiguredWeightClasses(s2.settings));
      const arr = curWc[sexKey] || [];
      if (!arr.some(x => Math.abs(Number(x) - num) < 0.01)) {
        arr.push(Math.round(num * 10) / 10);
        arr.sort((a, b) => a - b);
        curWc[sexKey] = arr;
        s2.settings.weightClasses = curWc;
      }
    });
    flashSetupSaved();
    rerender();
  };

  slot.querySelectorAll('[data-add-wc-btn]').forEach(btn => {
    btn.onclick = () => addWeightClassForSex(btn.dataset.addWcBtn);
  });

  slot.querySelectorAll('[data-add-wc-inp]').forEach(inp => {
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addWeightClassForSex(inp.dataset.addWcInp);
      }
    });
  });

  slot.querySelectorAll('[data-del-wc]').forEach(btn => {
    btn.onclick = () => {
      const [sexKey, valStr] = btn.dataset.delWc.split(':');
      const val = parseFloat(valStr);
      store.update(s2 => {
        const curWc = structuredClone(getConfiguredWeightClasses(s2.settings));
        const nextArr = (curWc[sexKey] || []).filter(x => Math.abs(Number(x) - val) > 0.01);
        if (nextArr.length > 0) {
          curWc[sexKey] = nextArr;
          s2.settings.weightClasses = curWc;
        }
      });
      flashSetupSaved();
      rerender();
    };
  });
}

function renderCloudSyncTab(slot, store) {
  const s = store.state;
  const conn = store.sync.connectionStatus || { state: 'off', message: 'Lokal tilstand' };

  const stateMeta = {
    online: {
      cls: 'hero-online',
      badge: 'HUL IGENNEM • ONLINE',
      headline: 'Live-forbindelse til Firebase er aktiv',
      sub: conn.message || 'Alle dommer-iPads, Weigh-in og Projektorskærm synkroniserer i realtid.'
    },
    connecting: {
      cls: 'hero-connecting',
      badge: 'FORBINDER…',
      headline: 'Tester forbindelse til databasen…',
      sub: 'Vent et øjeblik mens skrive- og læseadgang verificeres.'
    },
    error: {
      cls: 'hero-error',
      badge: 'FORBINDELSESFEJL',
      headline: 'Ingen hul igennem til Firebase',
      sub: conn.message || 'Tjek Database URL og Sikkerheds-token herunder.'
    },
    off: {
      cls: 'hero-off',
      badge: 'OFFLINE • LOKAL TILSTAND',
      headline: 'Cloud Sync er slået fra for dette stævne',
      sub: 'Stævnet gemmes sikkert i denne browser. Slå Cloud Sync til herunder når eksterne iPads skal kobles på.'
    }
  }[conn.state || 'off'];

  const lastSyncStr = conn.lastSyncedAt
    ? new Date(conn.lastSyncedAt).toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '—';

  slot.innerHTML = `
    <div class="cloud-tab-layout">
      <div class="card cloud-hero-card ${stateMeta.cls}">
        <div class="cloud-hero-top">
          <div>
            <span class="cloud-hero-badge">
              <span class="cloud-pulse-dot"></span>
              ${stateMeta.badge}
            </span>
            <h2 class="cloud-hero-title">${stateMeta.headline}</h2>
            <p class="cloud-hero-sub">${escapeAttr(stateMeta.sub)}</p>
          </div>

          <div class="cloud-topology">
            <div class="topo-node">
              <span class="topo-icon">💻</span>
              <small>Styrepult</small>
            </div>
            <div class="topo-line ${conn.state === 'online' ? 'line-live' : (conn.state === 'error' ? 'line-err' : '')}"></div>
            <div class="topo-node topo-db-node">
              <span class="topo-icon">☁️</span>
              <small>Firebase</small>
            </div>
            <div class="topo-line ${conn.state === 'online' ? 'line-live' : (conn.state === 'error' ? 'line-err' : '')}"></div>
            <div class="topo-node">
              <span class="topo-icon">📱</span>
              <small>iPads & Projektor</small>
            </div>
          </div>
        </div>

        <div class="cloud-metrics-grid">
          <div class="cloud-metric-box">
            <span class="metric-label">Svartid (Ping)</span>
            <strong class="metric-val">${conn.state === 'online' && conn.latencyMs !== null ? `${conn.latencyMs} ms` : '—'}</strong>
          </div>
          <div class="cloud-metric-box">
            <span class="metric-label">Aktivt Stævnerum</span>
            <strong class="metric-val">${escapeAttr(s.cloud.roomCode || '—')}</strong>
          </div>
          <div class="cloud-metric-box">
            <span class="metric-label">Sikkerhed</span>
            <strong class="metric-val">${s.cloud.secretToken ? '🔒 Token-beskyttet' : '🔓 Uden token'}</strong>
          </div>
          <div class="cloud-metric-box">
            <span class="metric-label">Senest synkroniseret</span>
            <strong class="metric-val">${lastSyncStr}</strong>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>⚙️ Firebase Database-indstillinger (${escapeAttr(s.meetName)})</h2>
        <p class="muted" style="margin:0.2rem 0 1rem">
          Du behøver kun indtaste URL og token her på hovedcomputeren — alle iPads får automatisk forbindelsen med, når de scanner QR-koderne under <strong>Skærme</strong>.
        </p>

        <div class="form-row">
          <label class="checkbox-card-row">
            <input type="checkbox" id="cld-enabled" ${s.cloud.enabled ? 'checked' : ''} />
            <span>
              <strong>Aktivér Realtime Cloud Sync for dette stævne</strong>
              <small class="muted" style="display:block">Synkroniserer dommerlys, vægtvalg, weigh-in og projektor live på tværs af enheder</small>
            </span>
          </label>
        </div>

        <div class="form-row">
          <label>Firebase Realtime Database URL</label>
          <input type="url" id="cld-url" placeholder="https://dit-projekt-default-rtdb.europe-west1.firebasedatabase.app" value="${escapeAttr(s.cloud.databaseUrl)}" />
        </div>

        <div class="form-row-inline">
          <div>
            <label>Stævne-rumkode</label>
            <input type="text" id="cld-room" value="${escapeAttr(s.cloud.roomCode)}" />
          </div>
          <div>
            <label>Sikkerheds-token (Database secret)</label>
            <input type="password" id="cld-token" placeholder="Indsæt Database secret" value="${escapeAttr(s.cloud.secretToken)}" />
          </div>
        </div>

        <div class="btn-row mt-sm" style="justify-content:space-between">
          <div class="btn-row">
            <button type="button" class="btn btn-good" id="btn-save-cloud">✓ Gem & Test forbindelse</button>
            <button type="button" class="btn btn-outline" id="btn-retest-cloud">↻ Test ping nu</button>
          </div>
          <button type="button" class="btn btn-outline text-danger" id="btn-wipe-cloud">🗑 Slet sky-data (GDPR)</button>
        </div>
      </div>
    </div>
  `;

  slot.querySelector('#btn-save-cloud').onclick = async () => {
    const newCloud = {
      enabled: slot.querySelector('#cld-enabled').checked,
      databaseUrl: slot.querySelector('#cld-url').value.trim(),
      roomCode: slot.querySelector('#cld-room').value.trim() || 'vih-1',
      secretToken: slot.querySelector('#cld-token').value.trim()
    };
    store.update(s2 => { s2.cloud = newCloud; }, false);
    if (!newCloud.enabled) {
      store.sync.disconnectFirebase(true);
      renderCloudSyncTab(slot, store);
      return;
    }
    renderCloudSyncTab(slot, store);
    const res = await store.sync.testConnection(newCloud);
    if (res.ok) {
      store.sync.connectFirebase(newCloud);
      await store.sync.pushToFirebase(store.state);
    }
    renderCloudSyncTab(slot, store);
  };

  slot.querySelector('#btn-retest-cloud').onclick = async () => {
    const candidateCloud = {
      enabled: true,
      databaseUrl: slot.querySelector('#cld-url').value.trim(),
      roomCode: slot.querySelector('#cld-room').value.trim() || 'vih-1',
      secretToken: slot.querySelector('#cld-token').value.trim()
    };
    store.sync.setStatus({ state: 'connecting', message: 'Måler svartid til Firebase…' });
    renderCloudSyncTab(slot, store);
    await store.sync.testConnection(candidateCloud);
    renderCloudSyncTab(slot, store);
  };

  slot.querySelector('#btn-wipe-cloud').onclick = async () => {
    if (!confirm('Er du sikker på, at du vil slette dette stævnes data fra Firebase-skyen? (Din lokale kopi på computeren bevares).')) return;
    await store.sync.clearCloudData(store.state.cloud);
    store.sync.setStatus({
      state: store.state.cloud.enabled ? 'online' : 'off',
      message: `Data for rummet "${store.state.cloud.roomCode}" er slettet fra skyen.`
    });
    renderCloudSyncTab(slot, store);
  };
}

function renderBackupTab(slot, store) {
  const s = store.state;
  const groups = store.getGroups();
  const updatedStr = s.updatedAt
    ? new Date(s.updatedAt).toLocaleString('da-DK', { dateStyle: 'short', timeStyle: 'medium' })
    : 'Lige nu';

  slot.innerHTML = `
    <div class="setup-two-col-layout">
      <div class="card">
        <h2>⬇ Eksportér sikkerhedskopi (JSON)</h2>
        <p class="muted" style="margin:0.2rem 0 1rem">
          Alt i appen gemmes automatisk i browserens <code>localStorage</code> ved hvert klik. Download gerne en JSON-fil før og efter stævnet som ekstra sikkerhed.
        </p>

        <div class="backup-summary-box">
          <div class="backup-stat-row"><span>Stævnenavn:</span> <strong>${escapeAttr(s.meetName)}</strong></div>
          <div class="backup-stat-row"><span>Tilmeldte løftere:</span> <strong>${s.lifters.length} løftere (${groups.length} grupper)</strong></div>
          <div class="backup-stat-row"><span>Programpunkter:</span> <strong>${(s.schedule || []).length} punkter</strong></div>
          <div class="backup-stat-row"><span>Sidst gemt lokalt:</span> <strong>${updatedStr}</strong></div>
        </div>

        <button type="button" class="btn btn-primary btn-lg" style="width:100%;margin-top:1rem" id="btn-export-json">
          ⬇ Download JSON Backup (${escapeAttr(s.meetName)})
        </button>
      </div>

      <div class="card">
        <h2>⬆ Indlæs / Gendan fra JSON-fil</h2>
        <p class="muted" style="margin:0.2rem 0 1rem">
          Indlæs en tidligere eksporteret stævnefil. Den oprettes sikkert som et selvstændigt stævne i din stævneliste øverst til venstre, så du ikke overskriver noget ved et uheld.
        </p>

        <label class="backup-dropzone file-btn">
          <span class="dropzone-icon">📂</span>
          <strong>Klik her for at vælge en JSON-backupfil</strong>
          <small class="muted">Understøtter .json eksporteret fra VIH Powerlifting Live</small>
          <input type="file" id="inp-import-json" accept=".json" hidden />
        </label>
      </div>
    </div>
  `;

  slot.querySelector('#btn-export-json').onclick = () => {
    const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${store.state.meetName.toLowerCase().replace(/[^a-z0-9æøå]+/gi, '-')}-backup.json`;
    a.click();
  };

  slot.querySelector('#inp-import-json').onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const newId = 'meet_' + Date.now();
        parsed.id = newId;
        store.multi.meets[newId] = store.mergeMeetDefaults(parsed);
        store.switchMeet(newId);
      } catch (_) {
        alert('Ugyldig JSON-fil.');
      }
    };
    reader.readAsText(file);
  };
}
