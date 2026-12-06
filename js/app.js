import { store } from './store.js';
import { renderAdminView } from './views/adminView.js';
import { renderLiftersView } from './views/liftersView.js';
import { renderScreensHubView } from './views/screensHubView.js';
import { renderSetupView } from './views/setupView.js';
import { renderProjectorView } from './views/projectorView.js';
import { renderLoaderView } from './views/loaderView.js';
import { renderAttemptView } from './views/attemptView.js';
import { renderSimplifiedView } from './views/simplifiedView.js';
import { renderJudgePadView, isJudgeActivelyHolding } from './views/judgePadView.js';

const appEl = document.getElementById('app');

appEl.innerHTML = `
  <div id="chrome-slot"></div>
  <main id="view-container"></main>
  <div id="modal-root"></div>
`;

const chromeSlot = document.getElementById('chrome-slot');
const viewContainer = document.getElementById('view-container');
const modalRoot = document.getElementById('modal-root');

const MAIN_TABS = [
  { id: 'admin', label: 'Styrepult' },
  { id: 'lifters', label: 'Løftere & Import' },
  { id: 'screens', label: 'Skærme' },
  { id: 'setup', label: 'Indstillinger' }
];

const EXTERNAL_VIEWS = new Set(['projector', 'loader', 'attempt', 'simplified', 'judge']);

function applyMeetTheme() {
  const theme = store.state?.settings?.theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'light' ? '#f1f5f9' : '#0f172a');
  }
}

function getRoute() {
  const params = new URLSearchParams(window.location.search);
  return {
    view: params.get('view') || 'admin',
    pos: params.get('pos') || 'chief'
  };
}

function setRoute(view, extra = {}) {
  const params = new URLSearchParams(window.location.search);
  params.set('view', view);
  if (!extra.pos) params.delete('pos');
  Object.entries(extra).forEach(([k, v]) => params.set(k, v));
  window.history.pushState({}, '', `?${params.toString()}`);
  modalRoot.innerHTML = '';
  renderApp(true);
}

export function openGlobalModal(htmlContent, onMount) {
  modalRoot.innerHTML = `<div class="modal-backdrop" id="global-modal-backdrop">${htmlContent}</div>`;
  const backdrop = document.getElementById('global-modal-backdrop');
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeGlobalModal();
  });
  if (onMount) onMount(modalRoot);
}

export function closeGlobalModal() {
  modalRoot.innerHTML = '';
  renderApp(true);
}

export function isModalOpen() {
  return modalRoot.children.length > 0;
}

function openQuickNewMeetModal() {
  openGlobalModal(`
    <div class="modal-card modal-wide">
      <h3>Opret nyt stævne</h3>
      <p class="muted">Hvert stævne har sine egne løftere, grupper, skivefarver, tema (dark/light) og indstillinger.</p>
      <div class="form-row">
        <label>Stævnenavn</label>
        <input type="text" id="new-meet-name" placeholder="Fx VIH Forår 2027" value="VIH Stævne ${new Date().getFullYear()}" />
      </div>
      <div class="form-row">
        <label><input type="checkbox" id="new-meet-copy" checked /> Kopiér stang-, skive-, tema- og farveindstillinger fra nuværende stævne</label>
      </div>
      <div class="form-row">
        <label><input type="checkbox" id="new-meet-sample" /> Indsæt demodeltagere fra start (ellers tomt stævne klar til import)</label>
      </div>
      <div class="modal-actions">
        <button class="btn btn-outline" id="nm-cancel">Annuller</button>
        <button class="btn btn-primary" id="nm-create">✓ Opret & skift til stævne</button>
      </div>
    </div>
  `, (root) => {
    const inp = root.querySelector('#new-meet-name');
    inp?.focus();
    inp?.select();
    root.querySelector('#nm-cancel').onclick = () => closeGlobalModal();
    root.querySelector('#nm-create').onclick = () => {
      const meetName = inp.value.trim() || 'Nyt Stævne';
      const copySettings = root.querySelector('#new-meet-copy').checked;
      const withSampleData = root.querySelector('#new-meet-sample').checked;
      store.createNewMeet({ meetName, copySettings, withSampleData });
      closeGlobalModal();
    };
  });
}

function renderApp(force = false) {
  applyMeetTheme();
  const { view, pos } = getRoute();

  if (!force) {
    if (isModalOpen()) return;
    if (view === 'judge' && isJudgeActivelyHolding()) return;

    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
      return;
    }
  }

  const isExternalScreen = EXTERNAL_VIEWS.has(view);
  const meets = store.getMeetsList();

  if (!isExternalScreen) {
    chromeSlot.innerHTML = `
      <header class="top-navbar">
        <div class="brand">
          <span class="brand-dot"></span>
          <select id="topbar-meet-select" class="meet-switcher-select" title="Skift aktivt stævne">
            ${meets.map(m => `<option value="${m.id}" ${m.isActive ? 'selected' : ''}>${m.meetName} (${m.lifterCount})</option>`).join('')}
          </select>
          <button class="btn btn-outline btn-xs" id="btn-quick-new-meet" title="Opret nyt stævne">+ Nyt stævne</button>
        </div>
        <nav class="nav-tabs">
          ${MAIN_TABS.map(item => `
            <button class="nav-tab ${view === item.id ? 'active' : ''}" data-nav="${item.id}">${item.label}</button>
          `).join('')}
        </nav>
      </header>
    `;
    viewContainer.className = '';
  } else {
    chromeSlot.innerHTML = `
      <div class="floating-screen-controls">
        <button class="btn-floating" id="btn-back-screens" title="Tilbage til Skærme-oversigten">← Skærme</button>
        <button class="btn-floating" id="btn-fullscreen" title="Fuldskærm">⛶</button>
      </div>
    `;
    viewContainer.className = view === 'judge' ? 'fullscreen-main judge-viewport' : 'fullscreen-main';
  }

  chromeSlot.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => setRoute(btn.dataset.nav));
  });

  chromeSlot.querySelector('#topbar-meet-select')?.addEventListener('change', (e) => {
    store.switchMeet(e.target.value);
    renderApp(true);
  });

  chromeSlot.querySelector('#btn-quick-new-meet')?.addEventListener('click', () => {
    openQuickNewMeetModal();
  });

  chromeSlot.querySelector('#btn-back-screens')?.addEventListener('click', () => setRoute('screens'));
  chromeSlot.querySelector('#btn-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  switch (view) {
    case 'lifters': renderLiftersView(viewContainer, store); break;
    case 'screens': renderScreensHubView(viewContainer, store, setRoute); break;
    case 'setup': renderSetupView(viewContainer, store); break;
    case 'projector': renderProjectorView(viewContainer, store); break;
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
    if (idx > 0) store.update(s => { s.currentGroup = groups[idx - 1]; });
  } else if (key === 'e') {
    const groups = store.getGroups();
    const idx = groups.indexOf(Number(store.state.currentGroup));
    if (idx >= 0 && idx < groups.length - 1) store.update(s => { s.currentGroup = groups[idx + 1]; });
  }
});

setInterval(() => {
  if (isModalOpen()) return;
  const s = store.state;
  const { view } = getRoute();
  const activeReveal = store.getActiveRevealedResult();

  if (view === 'judge') {
    if (activeReveal && !isJudgeActivelyHolding()) {
      renderApp(false);
    }
    return;
  }

  const hasRunningLiftTimer = Boolean(s.liftTimerEnd && s.liftTimerEnd > Date.now() - 2000);
  const hasRunningAttemptTimer = s.nextAttemptQueue.some(i => !i.confirmed && i.expiresAt > Date.now() - 2000);
  if (hasRunningLiftTimer || hasRunningAttemptTimer || activeReveal) {
    renderApp(false);
  }
}, 1000);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

renderApp(true);
