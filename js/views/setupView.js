import { FORMULAS } from '../logic/formulas.js';
import { DEFAULT_PLATES } from '../logic/plates.js';

let lastCloudCheckStatus = null;

export function renderSetupView(container, store) {
  const s = store.state;
  const st = s.settings;
  const meets = store.getMeetsList();
  const currentTheme = st.theme === 'light' ? 'light' : 'dark';

  const renderStatusBoxHtml = (statusObj) => {
    if (!s.cloud.enabled) {
      return `<div class="cloud-check-banner cloud-check-idle">⚪ Cloud Sync er slået fra — appen kører kun lokalt i denne browser.</div>`;
    }
    if (!statusObj || statusObj.state === 'checking') {
      return `<div class="cloud-check-banner cloud-check-pending">⏳ Tjekker om der er hul igennem til Firebase…</div>`;
    }
    if (statusObj.state === 'ok') {
      return `<div class="cloud-check-banner cloud-check-ok">🟢 ${statusObj.message}</div>`;
    }
    return `<div class="cloud-check-banner cloud-check-err">🔴 ${statusObj.message}</div>`;
  };

  container.innerHTML = `
    <div class="setup-screen">
      <div class="setup-grid">
        <div class="card">
          <h2>Dine Stævner (${meets.length})</h2>
          <p class="muted">Skift mellem stævner eller opret et nyt stævne med egne løftere, skivefarver, tema og indstillinger.</p>
          <div class="meets-list">
            ${meets.map(m => `
              <div class="meet-item-row ${m.isActive ? 'meet-item-active' : ''}">
                <div>
                  <strong>${m.meetName}</strong>
                  <span class="muted"> • ${m.lifterCount} løftere • Grp 0${m.currentGroup} (${m.currentDiscipline}) • ${m.theme === 'light' ? '☀️ Light' : '🌙 Dark'}</span>
                </div>
                <div class="btn-row">
                  ${m.isActive
                    ? `<span class="ref-pill ref-voted">Aktivt stævne</span>`
                    : `<button class="btn btn-primary btn-xs" data-switch-meet="${m.id}">Skift hertil</button>`
                  }
                  ${meets.length > 1
                    ? `<button class="btn btn-outline btn-xs text-danger" data-del-meet="${m.id}">Slet</button>`
                    : ''
                  }
                </div>
              </div>
            `).join('')}
          </div>
          <div class="btn-row mt-sm">
            <button class="btn btn-good" id="btn-create-meet-copy">+ Nyt stævne (kopiér indstillinger)</button>
            <button class="btn btn-outline" id="btn-create-meet-clean">+ Nyt stævne (standard)</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head-flex">
            <h2>Stævneindstillinger & Udseende</h2>
            <span class="autosave-pill" id="setup-autosave-pill">✓ Gemmer automatisk</span>
          </div>

          <div class="form-row mt-sm">
            <label>Farvetema (Gælder dette stævne på alle tilkoblede skærme)</label>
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
            <label>Stævnenavn</label>
            <input type="text" id="set-name" value="${s.meetName}" />
          </div>
          <div class="form-row">
            <label>Pointformel (Best Lifter & Point Forecast)</label>
            <select id="set-formula">
              ${Object.entries(FORMULAS).map(([k, f]) => `<option value="${k}" ${st.formula === k ? 'selected' : ''}>${f.name}</option>`).join('')}
            </select>
          </div>
          <div class="form-row-inline">
            <div>
              <label>Stangvægt (kg)</label>
              <input type="number" step="2.5" id="set-bar" value="${st.barWeight}" />
            </div>
            <div>
              <label>Lås pr. side (kg)</label>
              <input type="number" step="0.5" id="set-collar" value="${st.collarWeight}" />
            </div>
          </div>
          <div class="form-row">
            <label><input type="checkbox" id="set-use-collars" ${st.useCollars ? 'checked' : ''} /> Brug 2,5 kg konkurrencelåse som standard (Tom stang m. låse = 25 kg)</label>
          </div>
          <div class="form-row">
            <label><input type="checkbox" id="set-show-bw" ${st.showBodyweightOnPublic ? 'checked' : ''} /> Vis løfternes kropsvægt (KV) på offentlige skærme / projektor <em>(Fravalgt som standard)</em></label>
          </div>
          <div class="form-row">
            <label><input type="checkbox" id="set-show-wc" ${st.showWeightClassesOnPublic !== false ? 'checked' : ''} /> Opdel offentlig projektortabel i vægtklasser (slå fra hvis alt skal vises samlet pr. gruppe)</label>
          </div>
        </div>

        <div class="card">
          <div class="card-head-flex">
            <h2>Vægtskiver & Skivefarver</h2>
            <button class="btn btn-outline btn-xs" id="btn-reset-plate-colors">↺ IPF standardfarver</button>
          </div>
          <p class="muted">Ændringer på antal par og skivefarver gemmes automatisk med det samme.</p>
          <table class="plates-config-table">
            <thead><tr><th>Skive (kg)</th><th>Farve</th><th>Antal par</th></tr></thead>
            <tbody>
              ${st.plates.map((p, idx) => `
                <tr>
                  <td><strong>${p.weight} kg</strong></td>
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

        <div class="card">
          <h2>Multi-iPad Cloud Sync & Backup</h2>
          <p class="muted">
            Gratis Firebase Realtime Database synkroniserer dine 3 dommer-iPads, Next-Attempt iPad og Projektor på under 100 ms.
          </p>
          <div class="form-row">
            <label><input type="checkbox" id="cld-enabled" ${s.cloud.enabled ? 'checked' : ''} /> Aktivér Realtime Cloud Sync for dette stævne</label>
          </div>
          <div class="form-row">
            <label>Firebase Realtime Database URL</label>
            <input type="url" id="cld-url" placeholder="https://dit-projekt-default-rtdb.europe-west1.firebasedatabase.app" value="${s.cloud.databaseUrl}" />
          </div>
          <div class="form-row-inline">
            <div>
              <label>Stævne-rumkode</label>
              <input type="text" id="cld-room" value="${s.cloud.roomCode}" />
            </div>
            <div>
              <label>Sikkerheds-token (valgfri auth)</label>
              <input type="password" id="cld-token" placeholder="Database secret / token" value="${s.cloud.secretToken}" />
            </div>
          </div>
          <div class="btn-row">
            <button class="btn btn-good" id="btn-save-cloud">Gem & Forbind Sky</button>
            <button class="btn btn-outline" id="btn-retest-cloud">↻ Tjek forbindelse igen</button>
            <button class="btn btn-outline text-danger" id="btn-wipe-cloud">🗑 Slet sky-data (GDPR)</button>
          </div>

          <div id="cloud-status-slot" class="mt-sm">
            ${renderStatusBoxHtml(lastCloudCheckStatus)}
          </div>

          <hr class="divider" />
          <div class="btn-row">
            <button class="btn btn-outline" id="btn-export-json">⬇ Download JSON Backup (Dette stævne)</button>
            <label class="btn btn-outline file-btn">
              ⬆ Indlæs JSON Backup
              <input type="file" id="inp-import-json" accept=".json" hidden />
            </label>
          </div>
        </div>
      </div>
    </div>
  `;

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

  // Tema-knapper (Dark / Light på stævneniveau) — skifter øjeblikkeligt!
  container.querySelectorAll('[data-theme-choice]').forEach(btn => {
    btn.onclick = () => {
      const chosen = btn.dataset.themeChoice === 'light' ? 'light' : 'dark';
      store.update(s2 => {
        s2.settings.theme = chosen;
      });
      renderSetupView(container, store);
    };
  });

  // Realtime auto-save på alle generelle stævnefelter
  const saveBasicRealtime = () => {
    store.updateRealtime(s2 => {
      const nameVal = container.querySelector('#set-name').value.trim();
      if (nameVal) s2.meetName = nameVal;
      s2.settings.formula = container.querySelector('#set-formula').value;
      s2.settings.barWeight = parseFloat(container.querySelector('#set-bar').value) || 20;
      s2.settings.collarWeight = parseFloat(container.querySelector('#set-collar').value) || 2.5;
      s2.settings.useCollars = container.querySelector('#set-use-collars').checked;
      s2.settings.showBodyweightOnPublic = container.querySelector('#set-show-bw').checked;
      s2.settings.showWeightClassesOnPublic = container.querySelector('#set-show-wc').checked;
    });
    const topSelectOpt = document.querySelector(`#topbar-meet-select option[value="${s.id}"]`);
    if (topSelectOpt) {
      topSelectOpt.textContent = `${store.state.meetName} (${store.state.lifters.length})`;
    }
    flashSetupSaved();
  };

  ['#set-name', '#set-bar', '#set-collar'].forEach(sel => {
    container.querySelector(sel)?.addEventListener('input', saveBasicRealtime);
  });
  ['#set-formula', '#set-use-collars', '#set-show-bw', '#set-show-wc'].forEach(sel => {
    container.querySelector(sel)?.addEventListener('change', saveBasicRealtime);
  });

  // Realtime auto-save på skiver og skivefarver
  container.querySelectorAll('[data-plate-idx]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.dataset.plateIdx);
      store.updateRealtime(s2 => {
        s2.settings.plates[idx].pairs = Math.max(0, parseInt(inp.value, 10) || 0);
      });
      flashSetupSaved();
    });
  });

  container.querySelectorAll('[data-plate-color]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.dataset.plateColor);
      store.updateRealtime(s2 => {
        s2.settings.plates[idx].color = inp.value;
      });
      flashSetupSaved();
    });
  });

  const runLiveCloudCheck = async (cloudConfig) => {
    const slot = container.querySelector('#cloud-status-slot');
    if (!cloudConfig.enabled) {
      lastCloudCheckStatus = null;
      if (slot) slot.innerHTML = `<div class="cloud-check-banner cloud-check-idle">⚪ Cloud Sync er slået fra — appen kører kun lokalt i denne browser.</div>`;
      return;
    }

    lastCloudCheckStatus = { state: 'checking' };
    if (slot) slot.innerHTML = `<div class="cloud-check-banner cloud-check-pending">⏳ Tjekker om der er hul igennem til Firebase…</div>`;

    const res = await store.sync.testConnection(cloudConfig);
    lastCloudCheckStatus = {
      state: res.ok ? 'ok' : 'err',
      message: res.message,
      roomCode: cloudConfig.roomCode
    };

    if (res.ok) {
      store.sync.connectFirebase(cloudConfig);
      await store.sync.pushToFirebase(store.state);
    }

    const currentSlot = container.querySelector('#cloud-status-slot');
    if (currentSlot) {
      currentSlot.innerHTML = res.ok
        ? `<div class="cloud-check-banner cloud-check-ok">🟢 ${res.message}</div>`
        : `<div class="cloud-check-banner cloud-check-err">🔴 ${res.message}</div>`;
    }
  };

  if (s.cloud.enabled && (!lastCloudCheckStatus || lastCloudCheckStatus.roomCode !== s.cloud.roomCode)) {
    runLiveCloudCheck(s.cloud);
  }

  container.querySelectorAll('[data-switch-meet]').forEach(btn => {
    btn.onclick = () => {
      lastCloudCheckStatus = null;
      store.switchMeet(btn.dataset.switchMeet);
    };
  });

  container.querySelectorAll('[data-del-meet]').forEach(btn => {
    btn.onclick = () => {
      if (!confirm('Er du sikker på, at du vil slette dette stævne permanent?')) return;
      store.deleteMeet(btn.dataset.delMeet);
    };
  });

  container.querySelector('#btn-create-meet-copy').onclick = () => {
    const name = prompt('Navn på nyt stævne:', `VIH Stævne ${new Date().getFullYear()}`);
    if (!name) return;
    lastCloudCheckStatus = null;
    store.createNewMeet({ meetName: name, copySettings: true, withSampleData: false });
  };

  container.querySelector('#btn-create-meet-clean').onclick = () => {
    const name = prompt('Navn på nyt stævne:', `VIH Stævne ${new Date().getFullYear()}`);
    if (!name) return;
    lastCloudCheckStatus = null;
    store.createNewMeet({ meetName: name, copySettings: false, withSampleData: false });
  };

  container.querySelector('#btn-reset-plate-colors').onclick = () => {
    store.update(s2 => {
      s2.settings.plates.forEach((p, idx) => {
        if (DEFAULT_PLATES[idx]) p.color = DEFAULT_PLATES[idx].color;
      });
    });
    renderSetupView(container, store);
  };

  container.querySelector('#btn-save-cloud').onclick = () => {
    const newCloud = {
      enabled: container.querySelector('#cld-enabled').checked,
      databaseUrl: container.querySelector('#cld-url').value.trim(),
      roomCode: container.querySelector('#cld-room').value.trim() || 'vih-1',
      secretToken: container.querySelector('#cld-token').value.trim()
    };
    store.update(s2 => {
      s2.cloud = newCloud;
    }, false);

    if (!newCloud.enabled) {
      store.sync.disconnectFirebase();
    }
    runLiveCloudCheck(newCloud);
  };

  container.querySelector('#btn-retest-cloud').onclick = () => {
    const candidateCloud = {
      enabled: true,
      databaseUrl: container.querySelector('#cld-url').value.trim(),
      roomCode: container.querySelector('#cld-room').value.trim() || 'vih-1',
      secretToken: container.querySelector('#cld-token').value.trim()
    };
    runLiveCloudCheck(candidateCloud);
  };

  container.querySelector('#btn-wipe-cloud').onclick = async () => {
    if (!confirm('Er du sikker på, at du vil slette dette stævnes data fra skyen?')) return;
    await store.sync.clearCloudData(store.state.cloud);
    const slot = container.querySelector('#cloud-status-slot');
    if (slot) slot.innerHTML = `<div class="cloud-check-banner cloud-check-idle">🗑 Data for rummet (${store.state.cloud.roomCode}) er slettet fra Firebase.</div>`;
  };

  container.querySelector('#btn-export-json').onclick = () => {
    const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${store.state.meetName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-backup.json`;
    a.click();
  };

  container.querySelector('#inp-import-json').onchange = (e) => {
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
