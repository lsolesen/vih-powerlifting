import { getNextAttemptOptions } from '../logic/order.js';

export function renderSimplifiedView(container, store) {
  const s = store.state;
  const active = store.getCurrentAttempt();
  const unchosen = store.getUnchosenAttemptsForGroup(s.currentGroup, s.currentDiscipline);
  const timerSec = s.liftTimerEnd ? Math.max(0, Math.ceil((s.liftTimerEnd - Date.now()) / 1000)) : null;
  const latestNext = s.nextAttemptQueue[s.nextAttemptQueue.length - 1] || null;

  container.innerHTML = `
    <div class="simplified-screen">
      <div class="card simp-main-card">
        <div class="muted">G${s.currentGroup} • ${s.currentDiscipline}</div>
        ${active ? `
          <h1 class="simp-name">${active.lifter.name}</h1>
          <div class="simp-weight">${active.weight.toFixed(1)} kg <span class="muted">(${active.attemptNumber}. forsøg)</span></div>

          <div class="simp-judge-row">
            <button class="btn btn-good btn-giant" id="simp-good">Good lift</button>
            <button class="btn btn-bad btn-giant" id="simp-bad">No lift</button>
          </div>

          <div class="simp-timer-display">${timerSec !== null ? `${timerSec} sek` : '—'}</div>

          <div class="simp-bar-row">
            <button class="btn btn-primary btn-lg" id="simp-bar">Bar loaded</button>
            <button class="btn btn-outline btn-lg" id="simp-reset">Reset</button>
          </div>
        ` : unchosen.length > 0 ? `
          <h2>Afventer valg af næste vægt (${unchosen.length})…</h2>
        ` : `<h2>Ingen flere løft i G${s.currentGroup} (${s.currentDiscipline})</h2>`}
      </div>

      ${latestNext ? (() => {
        const { options, minNext } = getNextAttemptOptions(latestNext.lastWeight, latestNext.lastOutcome);
        const selLabel = latestNext.selectedWeight ? `${latestNext.selectedWeight} kg ✓` : 'Vælg vægt…';
        return `
          <div class="card simp-next-card">
            <h2>${latestNext.lot} &nbsp; ${latestNext.lifterName} <span class="muted">(${latestNext.discipline}${latestNext.nextRound + 1}: ${selLabel})</span></h2>
            <div class="weight-buttons-row center-row">
              ${options.map(w => `
                <button class="btn ${latestNext.selectedWeight === w && latestNext.confirmed ? 'btn-good' : 'btn-outline'}"
                  data-spick="${latestNext.lifterId}:${latestNext.discipline}:${latestNext.nextRound}:${w}">
                  ${w}
                </button>
              `).join('')}
              <button class="btn btn-primary" id="simp-plus" data-min="${minNext}">+</button>
            </div>
          </div>
        `;
      })() : ''}
    </div>
  `;

  container.querySelector('#simp-good')?.addEventListener('click', () => store.judgeCurrentLiftManually('good'));
  container.querySelector('#simp-bad')?.addEventListener('click', () => store.judgeCurrentLiftManually('bad'));
  container.querySelector('#simp-bar')?.addEventListener('click', () => store.setBarLoaded());
  container.querySelector('#simp-reset')?.addEventListener('click', () => store.resetCurrentLiftTimer());

  container.querySelectorAll('[data-spick]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [id, d, r, w] = btn.dataset.spick.split(':');
      store.setNextAttemptWeight(id, d, Number(r), parseFloat(w));
    });
  });

  container.querySelector('#simp-plus')?.addEventListener('click', (ev) => {
    const min = ev.target.dataset.min;
    const val = prompt('Indtast næste vægt (kg):', min);
    if (!val) return;
    const num = parseFloat(val.replace(',', '.'));
    if (!isNaN(num) && latestNext) {
      store.setNextAttemptWeight(latestNext.lifterId, latestNext.discipline, latestNext.nextRound, num);
    }
  });
}
