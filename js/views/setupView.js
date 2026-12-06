import { FORMULAS } from '../logic/formulas.js';
import { DEFAULT_PLATES } from '../logic/plates.js';

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderSetupView(container, store, options = {}) {
  const activeTab = ['general', 'cloud', 'backup'].includes(options.activeTab) ? options.activeTab : 'general';
  const onSwitchTab = options.onSwitchTab || ((nextTab) => {
    const p = new URLSearchParams(window.location.search);
    p.set('view', 'setup');
    p.set('tab', nextTab);
    window.history.pushState({}, '', `?${p.toString()}`);
    renderSetupView(container, store, { activeTab: nextTab });
  });

  const s = store.state;
  const st = s.settings;
  const conn = store.sync.connectionStatus || { state: 'off', message: 'Lokal tilstand' };

  const connDotCls = `subtab-dot-${conn.state || 'off'}`;

  container.innerHTML = `
    <div class="setup-screen">
      <div class="setup-subtabs-bar card">
        <div class="setup-subtabs-left">
          <button type="button" class="setup-subtab-btn ${activeTab === 'general' ? 'active' : ''}" data-setuptab="general">
            ⚙️ Stævne & Udstyr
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

  if (activeTab === 'cloud') {
    renderCloudSyncTab(bodySlot, store);
  } else if (activeTab === 'backup') {
    renderBackupTab(bodySlot, store);
  } else {
    renderGeneralAndEquipmentTab(bodySlot, store, flashSetupSaved, () => renderSetupView(container, store, options));
  }
}

function renderGeneralAndEquipmentTab(slot, store, flashSetupSaved, rerender) {
  const s = store.state;
  const st = s.settings;
  const currentTheme = st.theme === 'light' ? 'light' : 'dark';
  const emptyBarTotal = Number(st.barWeight || 20) + (st.useCollars ? Number(st.collarWeight || 2.5) * 2 : 0);

  slot.innerHTML = `
    <div class="setup-two-col-layout">
      <!-- VENSTRE KOLONNE: 2 selvstændige, overskuelige bokse (Stævne & Point + Udseende & Projektor) -->
      <div class="setup-stack-col">
        <div class="card">
          <h2>🏆 Stævneindstillinger</h2>
          <p class="muted" style="margin:0.2rem 0 0.85rem">Navn og pointsystem for det aktuelle stævne.</p>

          <div class="form-row">
            <label>Stævnenavn</label>
            <input type="text" id="set-name" value="${escapeAttr(s.meetName)}" />
          </div>
          <div class="form-row" style="margin-bottom:0">
            <label>Pointsystem (Best Lifter & Point Forecast)</label>
            <select id="set-formula">
              ${Object.entries(FORMULAS).map(([k, f]) => `<option value="${k}" ${st.formula === k ? 'selected' : ''}>${f.name}</option>`).join('')}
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

      <!-- HØJRE KOLONNE: Samlet udstyrsboks med Stang, Låse & Vægtskiver -->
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
      s2.settings.formula = slot.querySelector('#set-formula').value;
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
  ['#set-formula', '#set-use-collars', '#set-show-bw', '#set-show-wc'].forEach(sel => {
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
      <!-- Lækkert visuelt "Hul igennem" Status-Hero kort -->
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

          <!-- Visuel node-illustration: Styrepult <-> Firebase <-> iPads -->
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

      <!-- Konfigurationskort -->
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
