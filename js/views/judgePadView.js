/**
 * Dommer-iPad visning (v5):
 * 1. Kræver 2,0 sekunders uafbrudt hold-nede (både mus og iPad touch). Hurtige klik ignoreres 100% og viser en tydelig advarsel!
 * 2. Når en dommer har holdt nede i 2 sekunder, låses alle 4 knapper på skærmen:
 *    - Den valgte knap står med KÆMPE grøn/hvid ramme, flueben og "✓ DIN DOM (LÅST)"
 *    - De 3 fravalgte knapper mørklægges kraftigt (opacity 15%) med hængelås, så man øjeblikkeligt kan se præcis hvilken dom man har afgivet!
 * 3. Låsen og visningen bliver stående hele vejen igennem de 7 sekunders lys-visning på projektoren, før den skifter til næste løfter.
 */

const HOLD_DURATION_MS = 2000;

let activeHold = null; // { timerId, rafId, pointerId }

export function isJudgeActivelyHolding() {
  return activeHold !== null;
}

function clearHold() {
  if (!activeHold) return;
  clearTimeout(activeHold.timerId);
  cancelAnimationFrame(activeHold.rafId);
  activeHold = null;
}

export function renderJudgePadView(container, store, position = 'chief') {
  clearHold();

  const s = store.state;
  const revealed = store.getActiveRevealedResult();
  const active = store.getCurrentAttempt();

  const posNames = {
    left: 'VENSTRE DOMMER',
    chief: 'HOVEDDOMMER (CHIEF)',
    right: 'HØJRE DOMMER'
  };

  // Hvis de 3 store lys lige nu vises på projektoren (i 7 sekunder efter 3. dommers stemme),
  // fastholder vi denne løfter + dommerens egen afgivne stemme på dommer-iPad'en i alle 7 sekunder!
  let displayLifter = null;
  let myLockedVote = null;
  let statusBannerHtml = '';

  if (revealed) {
    displayLifter = {
      name: revealed.lifterName,
      weight: Number(revealed.weight) || 0,
      tag: `${revealed.discipline}${revealed.attemptNumber}`
    };
    const revLight = revealed.lights?.[position];
    if (revLight?.decision) {
      myLockedVote = { decision: revLight.decision, reason: revLight.reason || null };
    }
    const secLeft = Math.max(1, Math.ceil((revealed.expiresAt - Date.now()) / 1000));
    statusBannerHtml = `
      <div class="judge-top-banner banner-revealed">
        🔒 Alle 3 dommere har dømt — viser lys på storskærm (${secLeft}s)…
      </div>
    `;
  } else if (active) {
    displayLifter = {
      name: active.lifter.name,
      weight: active.weight,
      tag: `${active.discipline}${active.attemptNumber}`
    };
    const currentKey = store.getAttemptKey(active);
    const storeVote = s.referees[position];
    if (storeVote?.decision && storeVote?.attemptKey === currentKey) {
      myLockedVote = { decision: storeVote.decision, reason: storeVote.reason || null };
      statusBannerHtml = `
        <div class="judge-top-banner banner-locked">
          🔒 Din dom er registreret og låst — venter på de øvrige dommere…
        </div>
      `;
    } else {
      statusBannerHtml = `
        <div class="judge-top-banner banner-ready" id="judge-hold-hint">
          👆 Hold den ønskede knap nede i <strong>2 sekunder</strong> for at afgive dom
        </div>
      `;
    }
  }

  if (!displayLifter) {
    container.innerHTML = `
      <div class="judge-pad-screen">
        <div class="judge-pad-header">
          <span class="pos-badge">${posNames[position] || 'DOMMER'}</span>
          <div class="judge-lifter-info muted">Ingen ventende løftere i Gruppe 0${s.currentGroup} (${s.currentDiscipline})</div>
        </div>
        <div class="judge-empty-wait">Afventer næste løfter på platformen…</div>
      </div>
    `;
    return;
  }

  const isChosen = (dec, reas) => {
    if (!myLockedVote) return false;
    if (dec === 'good') return myLockedVote.decision === 'good';
    return myLockedVote.decision === 'bad' && (myLockedVote.reason || 'red') === reas;
  };

  const btnStateClass = (dec, reas) => {
    if (!myLockedVote) return '';
    return isChosen(dec, reas) ? 'judge-btn-chosen' : 'judge-btn-dimmed';
  };

  const renderChosenStamp = (dec, reas) => {
    if (!isChosen(dec, reas)) return '<span class="hold-countdown-tag"></span>';
    return `<span class="chosen-stamp-pill">✓ DIN DOM (LÅST)</span>`;
  };

  container.innerHTML = `
    <div class="judge-pad-screen ${myLockedVote ? 'pad-has-voted' : ''}" oncontextmenu="return false;">
      <div class="judge-pad-header">
        <div class="judge-header-top">
          <span class="pos-badge">${posNames[position] || 'DOMMER'}</span>
          <div class="judge-lifter-info">
            <strong>${displayLifter.name}</strong> • <span class="judge-kg">${displayLifter.weight.toFixed(1)} kg</span>
            <span class="muted">(${displayLifter.tag})</span>
          </div>
        </div>
        ${statusBannerHtml}
      </div>

      <div class="judge-buttons-area">
        <button type="button"
          class="judge-btn judge-btn-white ${btnStateClass('good', null)}"
          data-decision="good"
          data-reason=""
          ${myLockedVote ? 'disabled' : ''}>
          <div class="hold-progress-fill"></div>
          <div class="judge-btn-content">
            <span class="judge-circle white-circle">${isChosen('good', null) ? '✓' : ''}</span>
            <span class="judge-btn-label">HVIDT LYS<br/><small>GODKENDT (GOOD LIFT)</small></span>
            ${renderChosenStamp('good', null)}
          </div>
        </button>

        <div class="judge-red-cards-row">
          <button type="button"
            class="judge-btn judge-btn-red ${btnStateClass('bad', 'red')}"
            data-decision="bad"
            data-reason="red"
            ${myLockedVote ? 'disabled' : ''}>
            <div class="hold-progress-fill"></div>
            <div class="judge-btn-content">
              <span class="judge-circle red-circle">${isChosen('bad', 'red') ? '✓' : ''}</span>
              <span class="judge-btn-label">RØDT KORT<br/><small>Dybde / Lås / Kontrol</small></span>
              ${renderChosenStamp('bad', 'red')}
            </div>
          </button>

          <button type="button"
            class="judge-btn judge-btn-blue ${btnStateClass('bad', 'blue')}"
            data-decision="bad"
            data-reason="blue"
            ${myLockedVote ? 'disabled' : ''}>
            <div class="hold-progress-fill"></div>
            <div class="judge-btn-content">
              <span class="judge-circle blue-circle">${isChosen('bad', 'blue') ? '✓' : ''}</span>
              <span class="judge-btn-label">BLÅT KORT<br/><small>Nedadgående bevægelse</small></span>
              ${renderChosenStamp('bad', 'blue')}
            </div>
          </button>

          <button type="button"
            class="judge-btn judge-btn-yellow ${btnStateClass('bad', 'yellow')}"
            data-decision="bad"
            data-reason="yellow"
            ${myLockedVote ? 'disabled' : ''}>
            <div class="hold-progress-fill"></div>
            <div class="judge-btn-content">
              <span class="judge-circle yellow-circle">${isChosen('bad', 'yellow') ? '✓' : ''}</span>
              <span class="judge-btn-label">GULT KORT<br/><small>Signaler / Fødder / Sæde</small></span>
              ${renderChosenStamp('bad', 'yellow')}
            </div>
          </button>
        </div>
      </div>
    </div>
  `;

  // Hvis dommeren allerede har stemt, er alle knapper låst — tilknyt ingen klik/hold-events!
  if (myLockedVote) return;

  const hintEl = container.querySelector('#judge-hold-hint');

  container.querySelectorAll('.judge-btn').forEach(btn => {
    const fillEl = btn.querySelector('.hold-progress-fill');
    const countdownEl = btn.querySelector('.hold-countdown-tag');

    // Bloker almindelige click-events så intet kan trigges uden 2 sekunders hold-timer
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });

    const abortHold = (showEarlyReleaseMsg) => {
      if (!activeHold) return;
      clearHold();
      btn.classList.remove('is-holding');
      fillEl.style.width = '0%';
      if (countdownEl) countdownEl.textContent = '';
      if (showEarlyReleaseMsg && hintEl) {
        hintEl.innerHTML = '⚠️ Du slap for tidligt! Hold fingeren nede i <strong>hele 2 sekunder</strong>.';
        hintEl.classList.add('banner-warn');
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      e.preventDefault();
      clearHold();

      try { btn.setPointerCapture(e.pointerId); } catch (_) {}

      const startedAt = performance.now();
      btn.classList.add('is-holding');
      if (hintEl) {
        hintEl.innerHTML = '⏳ Holder nede… bliv ved med at holde i 2 sekunder!';
        hintEl.classList.remove('banner-warn');
      }

      const tick = () => {
        if (!activeHold) return;
        const elapsed = performance.now() - startedAt;
        const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
        const rem = Math.max(0, (HOLD_DURATION_MS - elapsed) / 1000);
        fillEl.style.width = `${pct}%`;
        if (countdownEl) countdownEl.textContent = `HOLD NEDE: ${rem.toFixed(1)}s`;
        if (elapsed < HOLD_DURATION_MS) {
          activeHold.rafId = requestAnimationFrame(tick);
        }
      };

      const timerId = setTimeout(() => {
        clearHold();
        navigator.vibrate?.([80, 40, 80]);
        const decision = btn.dataset.decision;
        const reason = btn.dataset.reason || null;
        store.submitRefereeSignal(position, decision, reason);
      }, HOLD_DURATION_MS);

      activeHold = {
        pointerId: e.pointerId,
        timerId,
        rafId: requestAnimationFrame(tick)
      };
    });

    btn.addEventListener('pointerup', () => abortHold(true));
    btn.addEventListener('pointercancel', () => abortHold(false));
    btn.addEventListener('lostpointercapture', () => abortHold(false));
  });
}
