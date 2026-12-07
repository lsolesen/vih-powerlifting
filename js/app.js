import { store } from './store.js';
import { attachTimesheetHooks } from './logic/timesheet.js';

attachTimesheetHooks(store);
import { initModalSystem, openGlobalModal, closeGlobalModal, isModalOpen } from './ui/modal.js';
import { renderAdminView, syncAdminBrowseToActive } from './views/adminView.js';
import { renderLiftersView } from './views/liftersView.js';
import { renderScheduleView } from './views/scheduleView.js';
import { renderResultsView } from './views/resultsView.js';
import { renderStatsView } from './views/statsView.js';
import { renderMeetsView } from './views/meetsView.js';
import { renderScreensHubView } from './views/screensHubView.js';
import { renderSetupView } from './views/setupView.js';
import { renderProjectorView } from './views/projectorView.js';
import { renderLoaderView } from './views/loaderView.js';
import { renderAttemptView } from './views/attemptView.js';
import { renderSimplifiedView } from './views/simplifiedView.js';
import { renderJudgePadView, isJudgeActivelyHolding, updateChiefBarTimerDom } from './views/judgePadView.js';
import { renderWeighinView } from './views/weighinView.js';

const appEl = document.getElementById('app');

appEl.innerHTML = `
  <div id="chrome-slot"></div>
  <main id="view-container"></main>
  <div id="modal-root"></div>
`;

const chromeSlot = document.getElementById('chrome-slot');
const viewContainer = document.getElementById('view-container');
const modalRoot = document.getElementById('modal-root');

initModalSystem(modalRoot, () => renderApp(true));

const MAIN_TABS = [
  { id: 'admin', label: 'Styrepult' },
  { id: 'lifters', label: 'Løftere' },
  { id: 'schedule', label: 'Program' },
  { id: 'results', label: 'Resultater' },
  { id: 'stats', label: 'Statistik' },
  { id: 'screens', label: 'Skærme' },
  { id: 'setup', label: 'Indstillinger' }
];

const EXTERNAL_VIEWS = new Set(['projector', 'loader', 'attempt', 'simplified', 'judge', 'weighin']);

function applyMeetTheme() {
  const theme = store.state?.settings?.theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'light' ? '#f1f5f9' : '#0f172a');
  }
}

function getLockedSession() {
  try {
    const raw = sessionStorage.getItem('vih_locked_screen');
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function setLockedSession(info) {
  try {
    if (!info) sessionStorage.removeItem('vih_locked_screen');
    else sessionStorage.setItem('vih_locked_screen', JSON.stringify(info));
  } catch (_) {}
}

function getRoute() {
  const params = new URLSearchParams(window.location.search);
  let view = params.get('view') || 'admin';
  let pos = params.get('pos') || 'chief';
  let tab = params.get('tab') || 'general';
  let kiosk = params.get('kiosk') === '1';
  let locked = params.get('lock') === '1';

  const isExt = EXTERNAL_VIEWS.has(view) || (view === 'results' && kiosk);
  if (locked && isExt) {
    setLockedSession({ view, pos, kiosk });
  } else {
    const saved = getLockedSession();
    if (saved) {
      locked = true;
      view = saved.view;
      pos = saved.pos || 'chief';
      kiosk = Boolean(saved.kiosk);
    }
  }

  return { view, pos, tab, kiosk, locked };
}

function setRoute(view, extra = {}) {
  const params = new URLSearchParams(window.location.search);
  params.set('view', view);
  if (!extra.pos) params.delete('pos');
  if (!extra.kiosk) params.delete('kiosk');
  if (!extra.tab) params.delete('tab');
  if (!extra.lock) params.delete('lock');
  Object.entries(extra).forEach(([k, v]) => params.set(k, v));
  window.history.pushState({}, '', `?${params.toString()}`);
  modalRoot.innerHTML = '';
  renderApp(true);
}

function addLockParamToUrl(rawUrl) {
  try {
    const u = new URL(rawUrl, window.location.href);
    const v = u.searchParams.get('view') || '';
    const isExt = EXTERNAL_VIEWS.has(v) || (v === 'results' && u.searchParams.get('kiosk') === '1');
    if (isExt) {
      u.searchParams.set('lock', '1');
    }
    return u.toString();
  } catch (_) {
    return rawUrl;
  }
}

function openAdminPinUnlockModal() {
  const expectedPin = String(store.state?.settings?.adminPin || '').trim();
  if (!expectedPin) return;
  openGlobalModal(`
    <div class="modal-card" style="max-width:380px">
      <h3>🔒 Lås skærm op</h3>
      <p class="muted" style="margin:0.25rem 0 0.75rem;font-size:0.88rem">
        Indtast stævnets Admin-PIN for at vende tilbage til Skærme & Styrepult.
      </p>
      <input type="password" inputmode="numeric" maxlength="8" id="pin-unlock-input" placeholder="Indtast PIN" autocomplete="off" style="width:100%;font-size:1.25rem;text-align:center;letter-spacing:0.25em;padding:0.55rem" />
      <div id="pin-unlock-err" class="text-danger" style="font-size:0.82rem;margin-top:0.4rem;min-height:1.1em"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="btn-pin-cancel">Annuller</button>
        <button type="button" class="btn btn-primary" id="btn-pin-submit">Lås op</button>
      </div>
    </div>
  `, (root) => {
    const input = root.querySelector('#pin-unlock-input');
    const errEl = root.querySelector('#pin-unlock-err');
    const tryUnlock = () => {
      const val = String(input?.value || '').trim();
      if (val === expectedPin) {
        setLockedSession(null);
        closeGlobalModal();
        setRoute('screens');
      } else {
        if (errEl) errEl.textContent = 'Forkert PIN-kode. Prøv igen.';
        if (input) { input.value = ''; input.focus(); }
      }
    };
    root.querySelector('#btn-pin-cancel')?.addEventListener('click', () => closeGlobalModal());
    root.querySelector('#btn-pin-submit')?.addEventListener('click', tryUnlock);
    input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') tryUnlock(); });
    setTimeout(() => input?.focus(), 40);
  });
}

function enhanceScreensHubLocking(root) {
  // Opgradér alle "Åbn i nyt vindue"-links og QR-koder med lock=1 (mens "Vis her" forbliver ulåst!)
  root.querySelectorAll('a[href*="view="]').forEach(a => {
    const rawHref = a.getAttribute('href');
    if (rawHref) {
      a.setAttribute('href', addLockParamToUrl(rawHref));
    }
  });

  root.querySelectorAll('img[src*="qrserver"], img[src*="view%3D"], img[src*="view="]').forEach(img => {
    try {
      const u = new URL(img.src, window.location.href);
      const dataParam = u.searchParams.get('data');
      if (dataParam && dataParam.includes('view=')) {
        u.searchParams.set('data', addLockParamToUrl(dataParam));
        img.src = u.toString();
      }
    } catch (_) {}
  });

  root.querySelectorAll('button, [data-copy-url]').forEach(el => {
    const attr = el.getAttribute('data-copy-url');
    if (attr && attr.includes('view=')) {
      el.setAttribute('data-copy-url', addLockParamToUrl(attr));
    }
    // Fang klik på "Kopiér link" så den kopierede URL også har lock=1
    if (el.tagName === 'BUTTON' && /kopi[eé]r link/i.test(el.textContent || '')) {
      const card = el.closest('.card, .screen-card, div');
      const linkInCard = card?.querySelector('a[href*="view="]');
      if (linkInCard && !el.dataset.lockEnhanced) {
        el.dataset.lockEnhanced = '1';
        el.addEventListener('click', () => {
          const lockedUrl = linkInCard.href;
          if (lockedUrl && navigator.clipboard?.writeText) {
            setTimeout(() => navigator.clipboard.writeText(lockedUrl).catch(() => {}), 30);
          }
        });
      }
    }
  });
}

function injectAdminPinCard(root) {
  const currentPin = String(store.state?.settings?.adminPin || '').trim();
  const host = root.querySelector('.setup-page, .settings-grid') || root;
  if (!host || host.querySelector('#card-admin-pin-setup')) return;

  const card = document.createElement('div');
  card.id = 'card-admin-pin-setup';
  card.className = 'card';
  card.style.marginTop = '1rem';
  card.innerHTML = `
    <div class="card-head-flex">
      <div>
        <h3>🔒 Låste skærme & Admin-PIN (valgfrit)</h3>
        <p class="muted" style="margin:0.2rem 0 0;font-size:0.86rem">
          Eksterne links & QR-koder fra <strong>Skærme</strong> åbnes automatisk i låst visning uden adgang til Styrepult og arkiv.
          Sætter du en PIN-kode her, vises en diskret 🔒-knap på låste skærme, så du kan låse op med koden.
        </p>
      </div>
      <span class="meet-status-pill ${currentPin ? 'pill-done' : ''}" style="${currentPin ? '' : 'background:var(--surface-2);color:var(--muted)'}">
        ${currentPin ? '✓ PIN aktiv' : 'Ingen PIN'}
      </span>
    </div>
    <div class="pin-setup-row mt-sm">
      <input type="password" inputmode="numeric" maxlength="8" id="inp-setup-admin-pin" value="${escapeHtml(currentPin)}" placeholder="Fx 1234 (lad stå tom for ingen PIN)" style="max-width:260px" />
      <button type="button" class="btn btn-primary btn-sm" id="btn-save-admin-pin">Gem PIN</button>
      ${currentPin ? '<button type="button" class="btn btn-outline btn-sm text-danger" id="btn-clear-admin-pin">Fjern PIN</button>' : ''}
    </div>
  `;
  host.appendChild(card);

  card.querySelector('#btn-save-admin-pin')?.addEventListener('click', () => {
    const val = String(card.querySelector('#inp-setup-admin-pin')?.value || '').trim();
    store.update(st => {
      st.settings.adminPin = val;
    });
    renderApp(true);
  });

  card.querySelector('#btn-clear-admin-pin')?.addEventListener('click', () => {
    store.update(st => {
      st.settings.adminPin = '';
    });
    renderApp(true);
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Samlet Stævne-administrator lige ved siden af stævne-selectboksen i topbaren:
 * Her opretter, skifter eller sletter man stævner — så alle faner i appen udelukkende handler om det valgte stævne!
 */
function openMeetsManagerModal() {
  const renderModalBody = () => {
    const meets = store.getMeetsList();
    openGlobalModal(`
      <div class="modal-card modal-wide">
        <div class="modal-head-row">
          <div>
            <h3>Administrér Stævner (${meets.length})</h3>
            <p class="muted" style="margin:0.2rem 0 0;font-size:0.85rem">Skift mellem dine stævner eller opret et nyt stævne.</p>
          </div>
        </div>

        <div class="meets-list">
          ${meets.map(m => `
            <div class="meet-item-row ${m.isActive ? 'meet-item-active' : ''}">
              <div>
                <strong>${escapeHtml(m.meetName)}</strong>
                <span class="muted"> • ${m.lifterCount} løftere • G${m.currentGroup} (${m.currentDiscipline})</span>
              </div>
              <div class="btn-row">
                ${m.isActive
                  ? `<span class="ref-pill ref-voted">Aktivt</span>`
                  : `<button type="button" class="btn btn-primary btn-xs" data-mm-switch="${m.id}">Vælg</button>`
                }
                ${meets.length > 1
                  ? `<button type="button" class="btn btn-outline btn-xs text-danger" data-mm-del="${m.id}">Slet</button>`
                  : ''
                }
              </div>
            </div>
          `).join('')}
        </div>

        <hr class="divider" />

        <div class="quick-section-label">Opret nyt stævne</div>
        <div class="form-row">
          <input type="text" id="nm-name-inp" placeholder="Navn på nyt stævne (fx VIH Forår 2027)" value="VIH Stævne ${new Date().getFullYear()}" />
        </div>
        <div class="form-row">
          <label><input type="checkbox" id="nm-copy-chk" checked /> Kopiér stang-, skive- og temaindstillinger fra nuværende stævne</label>
        </div>
        <div class="form-row">
          <label><input type="checkbox" id="nm-sample-chk" /> Indsæt eksempel-løftere fra start</label>
        </div>

        <div class="modal-actions" style="justify-content:space-between">
          <button type="button" class="btn btn-outline" id="mm-close">Luk</button>
          <button type="button" class="btn btn-good" id="mm-create">✓ Opret & skift til nyt stævne</button>
        </div>
      </div>
    `, (root) => {
      root.querySelectorAll('[data-mm-switch]').forEach(btn => {
        btn.onclick = () => {
          store.switchMeet(btn.dataset.mmSwitch);
          closeGlobalModal();
        };
      });

      root.querySelectorAll('[data-mm-del]').forEach(btn => {
        btn.onclick = () => {
          if (!confirm('Slet dette stævne permanent?')) return;
          store.deleteMeet(btn.dataset.mmDel);
          renderModalBody();
        };
      });

      root.querySelector('#mm-close').onclick = () => closeGlobalModal();
      root.querySelector('#mm-create').onclick = () => {
        const meetName = root.querySelector('#nm-name-inp').value.trim() || 'Nyt Stævne';
        const copySettings = root.querySelector('#nm-copy-chk').checked;
        const withSampleData = root.querySelector('#nm-sample-chk').checked;
        store.createNewMeet({ meetName, copySettings, withSampleData });
        closeGlobalModal();
      };
    });
  };

  renderModalBody();
}

function renderApp(force = false) {
  applyMeetTheme();
  const { view, pos, tab, kiosk, locked } = getRoute();

  // Opdatér dokumenttitlen så også Weigh-in og eksterne skærme har tydelig titel
  const meetTitle = store.state?.meetName || 'VIH Powerlifting';
  document.title = view === 'weighin'
    ? `Weigh-in — ${meetTitle}`
    : `${meetTitle} • Powerlifting Live`;

  if (!force) {
    if (isModalOpen()) return;
    if (view === 'judge' && isJudgeActivelyHolding()) return;

    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
      return;
    }
  }

  const isExternalScreen = EXTERNAL_VIEWS.has(view) || (view === 'results' && kiosk);
  const meets = store.getMeetsList();
  const projMode = store.state.projectorMode;
  const conn = store.sync.connectionStatus || { state: 'off', message: 'Lokal tilstand' };

  const dbStateClass = `db-state-${conn.state || 'off'}`;
  const dbTooltip = conn.state === 'online'
    ? `Database online${conn.latencyMs ? ` (${conn.latencyMs} ms)` : ''} — Klik for Cloud Sync-indstillinger`
    : conn.state === 'connecting'
      ? 'Forbinder til database… — Klik for Cloud Sync-indstillinger'
      : conn.state === 'error'
        ? `Databasefejl: ${conn.message} — Klik for at rette`
        : 'Lokal tilstand (Cloud Sync fra) — Klik for at sætte database op';

  if (!isExternalScreen) {
    chromeSlot.innerHTML = `
      <header class="top-navbar">
        <div class="brand">
          <span class="brand-dot"></span>
          <select id="topbar-meet-select" class="meet-switcher-select" title="Skift aktivt stævne">
            ${meets.map(m => `<option value="${m.id}" ${m.isActive ? 'selected' : ''}>${escapeHtml(m.meetName)} (${m.lifterCount})</option>`).join('')}
          </select>
          <button class="btn ${view === 'meets' ? 'btn-primary' : 'btn-outline'} btn-xs" id="btn-manage-meets" title="Opret, skift eller slet stævner">Stævner ⚙</button>
        </div>
        <div class="navbar-right-group">
          <nav class="nav-tabs">
            ${MAIN_TABS.map(item => `
              <button class="nav-tab ${view === item.id ? 'active' : ''}" data-nav="${item.id}">${item.label}</button>
            `).join('')}
          </nav>
          <button type="button" class="db-status-circle-btn ${dbStateClass}" id="btn-topbar-db" title="${escapeAttrTitle(dbTooltip)}" aria-label="${escapeAttrTitle(dbTooltip)}">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <ellipse cx="12" cy="5" rx="8" ry="3"></ellipse>
              <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5"></path>
              <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"></path>
            </svg>
            <span class="db-status-mini-dot"></span>
          </button>
        </div>
      </header>
    `;
    viewContainer.className = '';
  } else {
    chromeSlot.innerHTML = `
      <div class="floating-screen-controls">
        ${view === 'projector' && !locked ? `
          ${projMode === 'competition' ? `
            <button class="btn-floating ${store.state.settings?.showWeightClassesOnPublic ? 'btn-floating-toggle' : ''}" id="btn-proj-toggle-wc" title="Slå vægtklasse-opdeling til/fra på projektoren">
              ⚖️ Vægtklasser: ${store.state.settings?.showWeightClassesOnPublic ? 'TIL' : 'FRA'}
            </button>
          ` : ''}
          <button class="btn-floating ${projMode === 'schedule' ? 'btn-floating-toggle' : ''}" data-proj-direct="schedule">📅 Program</button>
          <button class="btn-floating ${projMode === 'competition' ? 'btn-floating-toggle' : ''}" data-proj-direct="competition">🏋️ Konkurrence</button>
          <button class="btn-floating ${projMode === 'results' ? 'btn-floating-toggle' : ''}" data-proj-direct="results">🏆 Resultater</button>
        ` : ''}
        ${!locked
          ? '<button class="btn-floating" id="btn-back-screens" title="Tilbage til Skærme-oversigten">← Skærme</button>'
          : (store.state.settings?.adminPin
              ? '<button class="btn-floating" id="btn-unlock-pin" title="Lås op med Admin-PIN">🔒</button>'
              : '')
        }
        <button class="btn-floating" id="btn-fullscreen" title="Fuldskærm">⛶</button>
      </div>
    `;
    viewContainer.className = view === 'judge' ? 'fullscreen-main judge-viewport' : 'fullscreen-main';
  }

  chromeSlot.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => setRoute(btn.dataset.nav));
  });

  chromeSlot.querySelector('#topbar-meet-select')?.addEventListener('change', (e) => {
    e.target.blur();
    store.switchMeet(e.target.value);
    renderApp(true);
  });

  chromeSlot.querySelector('#btn-manage-meets')?.addEventListener('click', () => {
    setRoute('meets');
  });

  chromeSlot.querySelector('#btn-topbar-db')?.addEventListener('click', () => {
    setRoute('setup', { tab: 'cloud' });
  });

  chromeSlot.querySelectorAll('[data-proj-direct]').forEach(btn => {
    btn.addEventListener('click', () => store.setProjectorMode(btn.dataset.projDirect));
  });

  chromeSlot.querySelector('#btn-proj-toggle-wc')?.addEventListener('click', () => {
    store.update(st => {
      st.settings.showWeightClassesOnPublic = !st.settings.showWeightClassesOnPublic;
    });
  });

  chromeSlot.querySelector('#btn-back-screens')?.addEventListener('click', () => setRoute('screens'));
  chromeSlot.querySelector('#btn-unlock-pin')?.addEventListener('click', () => openAdminPinUnlockModal());
  chromeSlot.querySelector('#btn-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  switch (view) {
    case 'lifters': renderLiftersView(viewContainer, store); break;
    case 'schedule': renderScheduleView(viewContainer, store); break;
    case 'results': renderResultsView(viewContainer, store, { isExternalScreen }); break;
    case 'stats': renderStatsView(viewContainer, store); break;
    case 'meets': renderMeetsView(viewContainer, store, setRoute); break;
    case 'screens':
      renderScreensHubView(viewContainer, store, setRoute);
      enhanceScreensHubLocking(viewContainer);
      break;
    case 'setup':
      renderSetupView(viewContainer, store, { activeTab: tab, onSwitchTab: (nextTab) => setRoute('setup', { tab: nextTab }) });
      if (!tab || tab === 'general') injectAdminPinCard(viewContainer);
      break;
    case 'projector': renderProjectorView(viewContainer, store); break;
    case 'weighin': renderWeighinView(viewContainer, store); break;
    case 'loader': renderLoaderView(viewContainer, store); break;
    case 'attempt': renderAttemptView(viewContainer, store); break;
    case 'simplified': renderSimplifiedView(viewContainer, store); break;
    case 'judge': renderJudgePadView(viewContainer, store, pos); break;
    default: renderAdminView(viewContainer, store); break;
  }
}

store.subscribe(() => renderApp(false));
window.addEventListener('popstate', () => renderApp(true));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isModalOpen()) {
    closeGlobalModal();
    return;
  }
  if (isModalOpen()) return;

  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const { view } = getRoute();
  if (view !== 'admin' && view !== 'simplified') return;

  const key = e.key.toLowerCase();
  if (key === 'g' || key === '+') store.judgeCurrentLiftManually('good');
  else if (key === 'n' || key === '-') store.judgeCurrentLiftManually('bad');
  else if (key === 'b' || key === '*') store.setBarLoaded();
  else if (key === 'r' || key === 'x') store.resetCurrentLiftTimer();
  else if (key === 'q') {
    const groups = store.getGroups();
    const idx = groups.indexOf(Number(store.state.currentGroup));
    if (idx > 0) {
      store.update(s => { s.currentGroup = groups[idx - 1]; });
      syncAdminBrowseToActive(store);
      renderApp(true);
    }
  } else if (key === 'e') {
    const groups = store.getGroups();
    const idx = groups.indexOf(Number(store.state.currentGroup));
    if (idx >= 0 && idx < groups.length - 1) {
      store.update(s => { s.currentGroup = groups[idx + 1]; });
      syncAdminBrowseToActive(store);
      renderApp(true);
    }
  }
});

setInterval(() => {
  if (isModalOpen()) return;
  const s = store.state;
  const { view } = getRoute();
  const activeReveal = store.getActiveRevealedResult();

  if (view === 'judge') {
    updateChiefBarTimerDom(store);
    if (activeReveal && !isJudgeActivelyHolding()) {
      renderApp(false);
    }
    return;
  }

  if (s.roundCountdownEnd && Date.now() >= s.roundCountdownEnd) {
    store.clearRoundCountdown();
    return;
  }

  if (store.processExpiredNextAttemptTimers()) {
    return;
  }

  const hasRunningLiftTimer = Boolean(s.liftTimerEnd && s.liftTimerEnd > Date.now() - 2000);
  const hasRunningAttemptTimer = s.nextAttemptQueue.some(i => !i.confirmed && i.expiresAt > Date.now() - 2000);
  const hasRunningRoundCountdown = Boolean(s.roundCountdownEnd && s.roundCountdownEnd > Date.now());
  const isProjectorSchedule = view === 'projector' && s.projectorMode === 'schedule';

  if (hasRunningLiftTimer || hasRunningAttemptTimer || hasRunningRoundCountdown || activeReveal || isProjectorSchedule) {
    renderApp(false);
  }
}, 1000);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

renderApp(true);

function escapeAttrTitle(str) {
  return String(str || '').replace(/"/g, '&quot;');
}
