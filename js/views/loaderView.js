import { calculatePlateLoad, formatPlateLoadHtml, renderBarbellSVG } from '../logic/plates.js';

export function renderLoaderView(container, store) {
  const s = store.state;
  const queue = store.getCurrentQueue();
  const active = queue[0] || null;
  const next = queue[1] || null;

  if (!active) {
    container.innerHTML = `
      <div class="loader-screen empty-loader">
        <h1>Ingen flere løft i G${s.currentGroup} (${s.currentDiscipline})</h1>
      </div>
    `;
    return;
  }

  const load = calculatePlateLoad(active.weight, s.settings);
  const nextLoad = next ? calculatePlateLoad(next.weight, s.settings) : null;
  const showRack = s.currentDiscipline !== 'DL';
  const rackHeight = s.currentDiscipline === 'SQ' ? active.lifter.rackSQ : (s.currentDiscipline === 'BP' ? active.lifter.rackBP : '');
  const nextRack = next
    ? (s.currentDiscipline === 'SQ' ? next.lifter.rackSQ : (s.currentDiscipline === 'BP' ? next.lifter.rackBP : ''))
    : '';

  container.innerHTML = `
    <div class="loader-screen">
      <div class="loader-header">
        <div>
          <div class="loader-disc-badge">${s.currentDiscipline === 'SQ' ? 'SQUAT' : (s.currentDiscipline === 'BP' ? 'BÆNKPRES' : 'DØDLØFT')} • Forsøg ${active.attemptNumber}</div>
          <h1 class="loader-lifter-name">${active.lifter.name}</h1>
        </div>
        ${showRack ? `
          <div class="loader-rack-box">
            <span class="rack-label">Rack-højde</span>
            <span class="rack-val">${rackHeight || '—'}</span>
          </div>
        ` : ''}
      </div>

      <div class="loader-main-grid">
        <div class="loader-weight-panel">
          <div class="loader-huge-kg">${String(active.weight.toFixed(1)).replace('.', ',')} <span>kg</span></div>
          <div class="loader-formula-display">
            ${formatPlateLoadHtml(load, { showPerSide: true })}
          </div>
          ${!load.valid ? `<div class="warning-banner">Bemærk: Rest på ${load.remainder.toFixed(2).replace('.', ',')} kg kan ikke rammes med valgte skiver!</div>` : ''}
        </div>

        <div class="loader-diagram-panel">
          ${renderBarbellSVG(load, false)}
        </div>
      </div>

      ${next ? `
        <div class="loader-next-preview">
          <div class="loader-next-lines">
            <div class="loader-next-line1">
              <span class="next-label">Næste løfter:</span>
              <strong class="next-lifter-name">${next.lifter.name}</strong>
            </div>
            <div class="loader-next-line2">
              <strong class="next-total-kg">${String(next.weight.toFixed(1)).replace('.', ',')} kg</strong>
              <span class="next-sep">—</span>
              <span class="next-plates-formula">${formatPlateLoadHtml(nextLoad, { showPerSide: true })}</span>
            </div>
          </div>

          ${showRack ? `
            <div class="loader-next-rack-box">
              <span class="next-rack-label">Rack</span>
              <span class="next-rack-val">${nextRack || '—'}</span>
            </div>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;
}
