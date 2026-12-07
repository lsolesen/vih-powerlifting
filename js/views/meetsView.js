import { computeLifterStats } from '../logic/formulas.js';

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

function getAllMeetsFull(store) {
  const rawMap = store.multi?.meets || {};
  const activeId = store.multi?.activeMeetId || store.state?.id;
  const list = Object.values(rawMap);
  const meets = list.length > 0 ? list : (store.state ? [store.state] : []);

  return meets
    .map(m => {
      const activeLifters = Array.isArray(m.lifters) ? m.lifters.filter(l => l.active !== false) : [];
      const finished = isMeetFinished(m);
      let totalKg = 0;
      let sumDots = 0;
      let validTot = 0;
      for (const l of activeLifters) {
        const st = computeLifterStats(l, m.settings || {});
        const liftSum = (Number(st.bestSQ) || 0) + (Number(st.bestBP) || 0) + (Number(st.bestDL) || 0);
        totalKg += liftSum;
        if (!st.isDisqualified && st.total > 0) {
          sumDots += st.dotsPoints;
          validTot++;
        }
      }
      const avgDots = validTot > 0 ? sumDots / validTot : 0;
      return {
        meet: m,
        id: m.id,
        name: m.meetName || 'Stævne',
        date: m.settings?.meetDate || '',
        lifterCount: activeLifters.length,
        currentGroup: m.currentGroup || 1,
        currentDiscipline: m.currentDiscipline || 'SQ',
        isActive: m.id === activeId,
        isFinished: finished,
        totalKg,
        avgDots
      };
    })
    .sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      if (a.date && b.date && a.date !== b.date) return b.date.localeCompare(a.date);
      return (Number(b.meet.createdAt) || 0) - (Number(a.meet.createdAt) || 0);
    });
}


function downloadFullArchiveBackup(store) {
  const rawMeets = store.multi?.meets && Object.keys(store.multi.meets).length > 0
    ? store.multi.meets
    : (store.state ? { [store.state.id || 'meet_default']: store.state } : {});

  const activeMeetId = store.multi?.activeMeetId || store.state?.id || Object.keys(rawMeets)[0] || null;
  const meetCount = Object.keys(rawMeets).length;

  const payload = {
    type: 'vih-powerlifting-full-archive',
    version: 1,
    exportedAt: new Date().toISOString(),
    meetCount,
    activeMeetId,
    meets: rawMeets
  };

  const today = new Date().toISOString().slice(0, 10);
  const filename = `vih-styrkeloft-fuld-backup-${today}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  try {
    localStorage.setItem('vih_last_full_backup_at', String(Date.now()));
  } catch (_) {}
}

function getBackupStatusHint(allMeets) {
  let lastBackupMs = 0;
  try {
    lastBackupMs = Number(localStorage.getItem('vih_last_full_backup_at') || 0);
  } catch (_) {}

  let latestUpdateMs = 0;
  for (const m of allMeets) {
    const u = Number(m?.meet?.updatedAt || m?.meet?.createdAt || 0);
    if (u > latestUpdateMs) latestUpdateMs = u;
  }

  if (!lastBackupMs) {
    return {
      kind: 'warn',
      text: '🛡️ Ingen fuld backup gemt endnu'
    };
  }

  const diffMs = Math.max(0, Date.now() - lastBackupMs);
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hasNewChanges = latestUpdateMs > (lastBackupMs + 2000);

  let ageText = '';
  if (diffDays === 0) {
    const d = new Date(lastBackupMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    ageText = `i dag kl. ${hh}:${mm}`;
  } else if (diffDays === 1) {
    ageText = 'i går';
  } else {
    ageText = `${diffDays} dage siden`;
  }

  if (hasNewChanges || diffDays >= 30) {
    return {
      kind: 'warn',
      text: `🛡️ Sidste fulde backup: ${ageText}${hasNewChanges ? ' (ændringer siden sidst)' : ''}`
    };
  }

  return {
    kind: 'ok',
    text: `🛡️ Sidste fulde backup: ${ageText}`
  };
}

function restoreFullArchiveFromText(text, store) {
  const parsed = JSON.parse(text);

  // Understøt både fuld arkiv-backup ({ meets: { ... } }) og evt. enkelt-stævne JSON
  let incomingMeets = null;
  let incomingActiveId = null;

  if (parsed && typeof parsed === 'object' && parsed.meets && typeof parsed.meets === 'object' && !Array.isArray(parsed.meets)) {
    incomingMeets = parsed.meets;
    incomingActiveId = parsed.activeMeetId || null;
  } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.lifters)) {
    const singleId = parsed.id || `meet_import_${Date.now()}`;
    incomingMeets = { [singleId]: { ...parsed, id: singleId } };
    incomingActiveId = singleId;
  } else {
    throw new Error('Filen genkendes ikke som en gyldig VIH Styrkeløft backup-fil.');
  }

  const entries = Object.entries(incomingMeets).filter(([, m]) => m && typeof m === 'object');
  if (entries.length === 0) {
    throw new Error('Backup-filen indeholder ingen stævner.');
  }

  const ok = confirm(
    `Gendan ${entries.length} ${entries.length === 1 ? 'stævne' : 'stævner'} fra backup-filen?\n\n` +
    `Eksisterende stævner med samme ID opdateres, mens andre stævner bevares.`
  );
  if (!ok) return 0;

  if (!store.multi) {
    store.multi = { activeMeetId: null, meets: {} };
  }
  if (!store.multi.meets) {
    store.multi.meets = {};
  }

  for (const [key, meetObj] of entries) {
    const id = meetObj.id || key;
    store.multi.meets[id] = { ...meetObj, id };
  }

  const targetId = (incomingActiveId && store.multi.meets[incomingActiveId])
    ? incomingActiveId
    : (store.multi.activeMeetId && store.multi.meets[store.multi.activeMeetId])
      ? store.multi.activeMeetId
      : Object.keys(store.multi.meets)[0];

  if (typeof store.switchMeet === 'function' && targetId) {
    store.switchMeet(targetId);
  } else if (typeof store.update === 'function') {
    store.update(() => {});
  }

  return entries.length;
}

export function renderMeetsView(container, store, setRoute) {
  const all = getAllMeetsFull(store);
  const ongoing = all.filter(x => !x.isFinished);
  const finished = all.filter(x => x.isFinished);
  const canDelete = all.length > 1;
  const backupHint = getBackupStatusHint(all);

  const renderMeetCard = (m) => `
    <div class="meet-card ${m.isActive ? 'meet-card-active' : ''}">
      <div class="meet-card-top">
        <div>
          <div class="meet-card-title-row">
            <strong>${escapeHtml(m.name)}</strong>
            ${m.isActive ? '<span class="meet-status-pill pill-active">Aktivt nu</span>' : ''}
            ${m.isFinished
              ? '<span class="meet-status-pill pill-done">✓ Færdigløftet</span>'
              : '<span class="meet-status-pill pill-live">● Igangværende</span>'
            }
          </div>
          <div class="meet-card-meta muted">
            <span>👥 ${m.lifterCount} løftere</span>
            ${m.date ? `<span>• 📅 ${escapeHtml(m.date)}</span>` : ''}
            ${!m.isFinished ? `<span>• G${m.currentGroup} (${m.currentDiscipline})</span>` : ''}
            ${m.isFinished && m.avgDots > 0 ? `<span>• ⭐ ${m.avgDots.toFixed(1).replace('.', ',')} gns. DOTS</span>` : ''}
            ${m.totalKg > 0 ? `<span>• 🏋️ ${(m.totalKg / 1000).toFixed(2).replace('.', ',')} tons</span>` : ''}
          </div>
        </div>
      </div>
      <div class="meet-card-actions">
        ${m.isActive
          ? `<button type="button" class="btn btn-primary btn-xs" data-mv-open="${escapeHtml(m.id)}">Åbn stævne →</button>`
          : `<button type="button" class="btn btn-primary btn-xs" data-mv-switch="${escapeHtml(m.id)}">Vælg stævne</button>`
        }
        <button type="button" class="btn btn-outline btn-xs" data-mv-results="${escapeHtml(m.id)}">🏆 Resultater</button>
        ${canDelete
          ? `<button type="button" class="btn btn-outline btn-xs text-danger" data-mv-del="${escapeHtml(m.id)}">Slet</button>`
          : ''
        }
      </div>
    </div>
  `;

  container.innerHTML = `
    <div class="meets-page">
      <div class="card meets-hero-card">
        <div class="card-head-flex">
          <div>
            <h2>🗂️ Alle Stævner (${all.length})</h2>
            <p class="muted" style="margin:0.2rem 0 0">
              Skift mellem dine stævner, opret nye konkurrencer eller hop direkte til resultaterne.
              <span class="backup-hint-inline backup-hint-${backupHint.kind}">${escapeHtml(backupHint.text)}</span>
            </p>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-good btn-sm" id="btn-mv-full-export" title="Gem alle stævner, løftere og indstillinger i én samlet JSON-fil">⬇ Fuld backup (alle ${all.length})</button>
            <button type="button" class="btn btn-outline btn-sm" id="btn-mv-full-restore" title="Indlæs en tidligere gemt fuld backup-fil">⬆ Gendan fuld backup</button>
            <input type="file" id="mv-full-restore-input" accept=".json,application/json" style="display:none" />
            <button type="button" class="btn btn-outline btn-sm" id="btn-mv-import-json">⬆ Importér enkelt stævne</button>
            <button type="button" class="btn btn-outline btn-sm" id="btn-mv-stats">📊 Statistik</button>
          </div>
        </div>
      </div>

      <!-- Opret nyt stævne -->
      <div class="card meets-create-card">
        <h3>➕ Opret nyt stævne</h3>
        <div class="meets-create-grid mt-sm">
          <div class="meets-create-main">
            <input type="text" id="mv-new-name" placeholder="Navn på nyt stævne (fx Styrkeløftstævne E2027)" value="VIH Stævne ${new Date().getFullYear()}" />
            <div class="meets-create-checks">
              <label><input type="checkbox" id="mv-copy-settings" checked /> Kopiér stang-, skive- og temaindstillinger fra aktivt stævne</label>
              <label><input type="checkbox" id="mv-sample-data" /> Indsæt eksempel-løftere fra start</label>
            </div>
          </div>
          <div>
            <button type="button" class="btn btn-good" id="btn-mv-create">✓ Opret & skift til nyt stævne</button>
          </div>
        </div>
      </div>

      ${ongoing.length > 0 ? `
        <div class="card">
          <div class="card-head-flex">
            <h3>⚡ Igangværende / Kommende (${ongoing.length})</h3>
            <span class="muted">Medtager endnu ikke i Statistik før alle forsøg er færdigløftet</span>
          </div>
          <div class="meets-cards-grid mt-sm">
            ${ongoing.map(renderMeetCard).join('')}
          </div>
        </div>
      ` : ''}

      <div class="card">
        <div class="card-head-flex">
          <h3>🏛️ Færdigløftede stævner i arkivet (${finished.length})</h3>
          <span class="muted">Indgår automatisk i Statistik & Skolerekorder</span>
        </div>
        ${finished.length > 0 ? `
          <div class="meets-cards-grid mt-sm">
            ${finished.map(renderMeetCard).join('')}
          </div>
        ` : `
          <p class="muted mt-sm">Ingen færdigløftede stævner endnu.</p>
        `}
      </div>
    </div>
  `;

  container.querySelector('#btn-mv-create')?.addEventListener('click', () => {
    const meetName = container.querySelector('#mv-new-name')?.value.trim() || 'Nyt Stævne';
    const copySettings = Boolean(container.querySelector('#mv-copy-settings')?.checked);
    const withSampleData = Boolean(container.querySelector('#mv-sample-data')?.checked);
    store.createNewMeet({ meetName, copySettings, withSampleData });
    setRoute('lifters');
  });

  container.querySelector('#btn-mv-full-export')?.addEventListener('click', () => {
    downloadFullArchiveBackup(store);
    renderMeetsView(container, store, setRoute);
  });

  const restoreInput = container.querySelector('#mv-full-restore-input');
  container.querySelector('#btn-mv-full-restore')?.addEventListener('click', () => {
    if (restoreInput) {
      restoreInput.value = '';
      restoreInput.click();
    }
  });

  restoreInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const count = restoreFullArchiveFromText(String(reader.result || ''), store);
        if (count > 0) {
          alert(`✓ Fuld backup gendannet (${count} ${count === 1 ? 'stævne' : 'stævner'} indlæst).`);
          renderMeetsView(container, store, setRoute);
        }
      } catch (err) {
        alert(`Kunne ikke gendanne backup: ${err.message || err}`);
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  container.querySelector('#btn-mv-import-json')?.addEventListener('click', () => {
    setRoute('setup', { tab: 'backup' });
  });

  container.querySelector('#btn-mv-stats')?.addEventListener('click', () => {
    setRoute('stats');
  });

  container.querySelectorAll('[data-mv-open]').forEach(btn => {
    btn.onclick = () => {
      setRoute('admin');
    };
  });

  container.querySelectorAll('[data-mv-switch]').forEach(btn => {
    btn.onclick = () => {
      store.switchMeet(btn.dataset.mvSwitch);
      renderMeetsView(container, store, setRoute);
    };
  });

  container.querySelectorAll('[data-mv-results]').forEach(btn => {
    btn.onclick = () => {
      store.switchMeet(btn.dataset.mvResults);
      setRoute('results');
    };
  });

  container.querySelectorAll('[data-mv-del]').forEach(btn => {
    btn.onclick = () => {
      if (!confirm('Slet dette stævne permanent?')) return;
      store.deleteMeet(btn.dataset.mvDel);
      renderMeetsView(container, store, setRoute);
    };
  });
}
