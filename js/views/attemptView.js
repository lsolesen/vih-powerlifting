import { getNextAttemptOptions, getDisciplineData, getDL3ChangeConstraints } from '../logic/order.js';

export function renderAttemptView(container, store) {
  const s = store.state;
  const now = Date.now();

  const pendingItems = s.nextAttemptQueue.filter(item => {
    const lifter = s.lifters.find(l => l.id === item.lifterId);
    if (!lifter) return false;
    const { statuses } = getDisciplineData(lifter, item.discipline);
    if (statuses[item.nextRound] !== 'pending') return false;
    return !item.confirmed || (now - (item.expiresAt - 60000)) < 90000;
  });

  const groupLifters = s.lifters.filter(l => Number(l.group) === Number(s.currentGroup));
  const active = store.getCurrentAttempt();
  const isDL = s.currentDiscipline === 'DL';

  const dl3ChangeableLifters = isDL
    ? groupLifters.filter(l => l.dlStatus[2] === 'pending' && Number(l.dl[2]) > 0 && (l.dlStatus[1] === 'good' || l.dlStatus[1] === 'bad' || l.dlStatus[1] === 'skip'))
    : [];

  container.innerHTML = `
    <div class="attempt-screen">
      <div class="card">
        <h2>Vælg din næste vægt — G${s.currentGroup} (${s.currentDiscipline})</h2>
        <p class="muted">Tryk på din næste ønskede vægt inden 60 sekunder efter dit løft.</p>
      </div>

      <div class="attempt-cards-list">
        ${pendingItems.length > 0 ? pendingItems.map(item => {
          const secLeft = Math.max(0, Math.ceil((item.expiresAt - now) / 1000));
          const { minNext, options } = getNextAttemptOptions(item.lastWeight, item.lastOutcome);
          const hasChosen = item.confirmed && item.selectedWeight !== null && item.selectedWeight !== undefined;
          const isAuto = !item.confirmed && item.autoAssigned && item.selectedWeight;

          return `
            <div class="card attempt-picker-card ${hasChosen ? 'attempt-confirmed' : ''}">
              <div class="attempt-card-head">
                <div>
                  <span class="lot-badge">G${s.currentGroup} • Lot ${item.lot}</span>
                  <h3>${item.lifterName}</h3>
                  <span class="muted">Sidste løft: ${item.lastWeight.toFixed(1)} kg (${item.lastOutcome === 'good' ? 'Godkendt ✓' : 'Underkendt ✕'}) → Vælger <strong>${item.discipline}${item.nextRound + 1}</strong></span>
                </div>
                <div class="attempt-status-right">
                  ${hasChosen
                    ? `<span class="confirmed-pill">Valgt: ${Number(item.selectedWeight).toFixed(1)} kg ✓</span>`
                    : isAuto
                      ? `<span class="timer-pill">Tid udløbet → Sat til ${Number(item.selectedWeight).toFixed(1)} kg</span>`
                      : `<span class="timer-pill ${secLeft <= 15 ? 'clock-urgent' : ''}">${secLeft}s tilbage</span>`
                  }
                </div>
              </div>

              <div class="weight-buttons-row">
                ${options.map(w => `
                  <button class="btn weight-choice-btn ${(hasChosen || isAuto) && Number(item.selectedWeight) === w ? 'btn-good' : 'btn-outline'}"
                    data-pick="${item.lifterId}:${item.discipline}:${item.nextRound}:${w}">
                    ${w % 1 === 0 ? w : w.toFixed(1)}
                  </button>
                `).join('')}
                <button class="btn btn-primary weight-custom-btn" data-custom="${item.lifterId}:${item.discipline}:${item.nextRound}:${minNext}">+ Anden vægt</button>
              </div>
            </div>
          `;
        }).join('') : `
          <div class="card empty-attempt-box">
            <h3>Ingen løftere venter på at vælge vægt lige nu</h3>
            <p class="muted">Så snart et 1. eller 2. forsøg er bedømt, dukker løfterens navn og vægtknapper automatisk op her!</p>
          </div>
        `}
      </div>

      ${isDL && dl3ChangeableLifters.length > 0 ? `
        <div class="card dl3-ipad-card">
          <h3>Dødløft 3. forsøg — Taktisk vægtændring (Op til 2 ændringer op/ned)</h3>
          <p class="muted">I 3. runde af dødløft må du ændre din indmeldte vægt op til 2 gange, så længe du ikke er kaldt til klar stang, og vægten ikke sættes under stangens nuværende vægt i runde 3.</p>
          <div class="dl3-lifter-list">
            ${dl3ChangeableLifters.map(l => {
              const rules = getDL3ChangeConstraints(l, groupLifters, active, s.barLoaded);
              return `
                <div class="dl3-lifter-row">
                  <div>
                    <strong>${l.name}</strong> — Nuværende DL3: <strong>${l.dl[2].toFixed(1)} kg</strong>
                    <span class="muted"> (Min: ${rules.minAllowed.toFixed(1)} kg)</span>
                  </div>
                  <div class="dl3-row-right">
                    <span class="ref-pill ${rules.remaining > 0 ? 'ref-voted' : ''}">Ændringer tilbage: ${rules.remaining} af 2</span>
                    <button class="btn btn-primary btn-sm" data-ipad-dl3="${l.id}:${rules.minAllowed}:${l.dl[2]}" ${!rules.canChange ? 'disabled' : ''}>
                      Ændr DL3 vægt
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      <div class="card manual-change-box">
        <h3>Ændr åbningsvægt (1. forsøg) i G${s.currentGroup}</h3>
        <div class="manual-change-controls">
          <select id="manual-lifter-select">
            <option value="">— Vælg løfter —</option>
            ${groupLifters.map(l => `<option value="${l.id}">${l.lot} - ${l.name}</option>`).join('')}
          </select>
          <div id="manual-lifter-buttons"></div>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-pick]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [lifterId, disc, roundStr, weightStr] = btn.dataset.pick.split(':');
      store.setNextAttemptWeight(lifterId, disc, Number(roundStr), parseFloat(weightStr));
    });
  });

  container.querySelectorAll('[data-custom]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [lifterId, disc, roundStr, minStr] = btn.dataset.custom.split(':');
      const input = prompt(`Indtast ønsket vægt i kg (min. ${minStr} kg, deleligt med 2,5):`, minStr);
      if (!input) return;
      const val = parseFloat(input.replace(',', '.'));
      if (isNaN(val) || val < parseFloat(minStr)) {
        alert(`Vægten skal være mindst ${minStr} kg.`);
        return;
      }
      store.setNextAttemptWeight(lifterId, disc, Number(roundStr), val);
    });
  });

  container.querySelectorAll('[data-ipad-dl3]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [lifterId, minStr, curStr] = btn.dataset.ipadDl3.split(':');
      const input = prompt(`Indtast ny vægt for 3. Dødløft (min. ${minStr} kg — tæller som 1 af dine 2 tilladte ændringer):`, curStr);
      if (!input) return;
      const val = parseFloat(input.replace(',', '.'));
      if (isNaN(val)) return;
      const err = store.setNextAttemptWeight(lifterId, 'DL', 2, val, { countAsDL3Change: true });
      if (err) alert(err);
    });
  });

  const selectEl = container.querySelector('#manual-lifter-select');
  const manualSlot = container.querySelector('#manual-lifter-buttons');
  selectEl.addEventListener('change', () => {
    const lifter = s.lifters.find(l => l.id === selectEl.value);
    if (!lifter) { manualSlot.innerHTML = ''; return; }
    const { weights, statuses } = getDisciplineData(lifter, s.currentDiscipline);
    if (statuses[0] !== 'pending') {
      manualSlot.innerHTML = `<span class="muted">${lifter.name} har allerede gennemført 1. forsøg i ${s.currentDiscipline}.</span>`;
      return;
    }
    const base = Math.max(20, weights[0] - 5);
    const { options } = getNextAttemptOptions(base, 'bad');

    manualSlot.innerHTML = `
      <div class="mt-sm">
        <p>Vælg ny startvægt for <strong>${lifter.name}</strong> (${s.currentDiscipline}1, nuværende: ${weights[0]} kg):</p>
        <div class="weight-buttons-row">
          ${options.map(w => `<button class="btn btn-outline" data-mpick="${w}">${w}</button>`).join('')}
          <button class="btn btn-primary" id="mpick-custom">+ Tast selv</button>
        </div>
      </div>
    `;
    manualSlot.querySelectorAll('[data-mpick]').forEach(b => {
      b.onclick = () => store.setNextAttemptWeight(lifter.id, s.currentDiscipline, 0, parseFloat(b.dataset.mpick));
    });
    manualSlot.querySelector('#mpick-custom').onclick = () => {
      const inp = prompt('Ny åbningsvægt i kg:', String(weights[0]));
      if (!inp) return;
      const v = parseFloat(inp.replace(',', '.'));
      if (!isNaN(v) && v >= 20) store.setNextAttemptWeight(lifter.id, s.currentDiscipline, 0, v);
    };
  });
}
