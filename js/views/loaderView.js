import { calculatePlateLoad, renderBarbellSVG } from '../logic/plates.js';

export function renderLoaderView(container, store) {
  const s = store.state;
  const queue = store.getCurrentQueue();
  const active = queue[0] || null;
  const next = queue[1] || null;

  if (!active) {
    container.innerHTML = `
      <div class="loader-screen empty-loader">
        <h1>Ingen flere løft i Gruppe 0${s.currentGroup} (${s.currentDiscipline})</h1>
      </div>
    `;
    return;
  }

  const load = calculatePlateLoad(active.weight, s.settings);
  const nextLoad = next ? calculatePlateLoad(next.weight, s.settings) : null;
  const rackHeight = s.currentDiscipline === 'SQ' ? active.lifter.rackSQ : (s.currentDiscipline === 'BP' ? active.lifter.rackBP : '');

  container.innerHTML = `
    <div class="loader-screen">
      <div class="loader-header">
        <div>
          <div class="loader-disc-badge">${s.currentDiscipline === 'SQ' ? 'SQUAT' : (s.currentDiscipline === 'BP' ? 'BÆNKPRES' : 'DØDLØFT')} • Forsøg ${active.attemptNumber}</div>
          <h1 class="loader-lifter-name">${active.lifter.name}</h1>
        </div>
        <div class="loader-rack-box">
          <span class="rack-label">Rack / Højde</span>
          <span class="rack-val">${rackHeight || '—'}</span>
        </div>
      </div>

      <div class="loader-main-grid">
        <div class="loader-weight-panel">
          <div class="loader-huge-kg">${active.weight.toFixed(1)} <span>kg</span></div>
          <div class="loader-formula-text">${load.groupedText} <span class="muted">(pr. side)</span></div>
          ${!load.valid ? `<div class="warning-banner">Bemærk: Rest på ${load.remainder.toFixed(2)} kg kan ikke rammes med valgte skiver!</div>` : ''}
          <div class="loader-actions">
            <button class="btn ${s.barLoaded ? 'btn-good' : 'btn-primary'} btn-xl" id="loader-ready-btn">
              ${s.barLoaded ? '✓ STANGEN ER MELDT KLAR' : '🔔 MELD STANG KLAR'}
            </button>
          </div>
        </div>

        <div class="loader-diagram-panel">
          ${renderBarbellSVG(load, false)}
        </div>
      </div>

      ${next ? `
        <div class="loader-next-preview">
          <span>Næste løfter: <strong>${next.lifter.name}</strong> — <strong>${next.weight.toFixed(1)} kg</strong> (${nextLoad.groupedText})</span>
          ${s.currentDiscipline !== 'DL' ? `<span>Rack: <strong>${(s.currentDiscipline === 'SQ' ? next.lifter.rackSQ : next.lifter.rackBP) || '—'}</strong></span>` : ''}
        </div>
      ` : ''}
    </div>
  `;

  container.querySelector('#loader-ready-btn').addEventListener('click', () => {
    store.setBarLoaded();
  });
}
