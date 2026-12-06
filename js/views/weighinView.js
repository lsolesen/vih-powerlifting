import { openGlobalModal, closeGlobalModal } from '../ui/modal.js';

let localSearchQuery = '';
let localGroupFilter = 'ALL'; // 'ACTIVE_WI' | 'ALL' | '1' | '2' ...
let hideCheckedIn = false;

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderWeighinView(container, store) {
  const s = store.state;
  const groups = store.getGroups();

  const weighInItems = (s.schedule || []).filter(it => it.type === 'weighin');
  const activeWiItem = weighInItems.find(w => w.id === s.activeWeighInId) || weighInItems[0] || null;

  const wiCoversSubset = Boolean(
    activeWiItem &&
    Array.isArray(activeWiItem.groups) &&
    activeWiItem.groups.length > 0 &&
    activeWiItem.groups.length < groups.length
  );

  if (localGroupFilter === 'ACTIVE_WI' && !wiCoversSubset) {
    localGroupFilter = 'ALL';
  }

  let allowedGroups = null;
  if (localGroupFilter === 'ACTIVE_WI' && wiCoversSubset) {
    allowedGroups = new Set(activeWiItem.groups.map(Number));
  } else if (localGroupFilter !== 'ALL' && localGroupFilter !== 'ACTIVE_WI') {
    allowedGroups = new Set([Number(localGroupFilter)]);
  }

  const scopeLifters = s.lifters.filter(l => !allowedGroups || allowedGroups.has(Number(l.group)));
  const checkedInCount = scopeLifters.filter(l => Boolean(l.weighedIn)).length;
  const remainingCount = scopeLifters.length - checkedInCount;

  const filteredLifters = scopeLifters
    .filter(l => {
      if (hideCheckedIn && l.weighedIn) return false;
      if (!localSearchQuery.trim()) return true;
      const q = localSearchQuery.trim().toLowerCase();
      return l.name.toLowerCase().includes(q);
    })
    .sort((a, b) => Number(a.group) - Number(b.group) || a.name.localeCompare(b.name, 'da'));

  container.innerHTML = `
    <div class="weighin-kiosk-screen">
      <div class="card wi-compact-bar">
        <div class="wi-bar-left">
          <span class="wi-heading-pill">⚖️ WEIGH-IN</span>
          <h1 class="wi-compact-title">Weigh-in <span class="wi-meet-divider">•</span> <span class="wi-meet-sub">${escapeAttr(s.meetName)}</span></h1>
          ${weighInItems.length > 1 ? `
            <select id="wi-session-select" class="wi-session-compact">
              ${weighInItems.map(w => `
                <option value="${w.id}" ${activeWiItem?.id === w.id ? 'selected' : ''}>
                  ${w.time} ${w.title}
                </option>
              `).join('')}
            </select>
          ` : ''}
        </div>

        <div class="wi-bar-center">
          ${wiCoversSubset ? `
            <button type="button" class="wi-grp-pill ${localGroupFilter === 'ACTIVE_WI' ? 'active' : ''}" data-wifilter="ACTIVE_WI">
              Weigh-in (G${activeWiItem.groups.join('+')})
            </button>
          ` : ''}
          <button type="button" class="wi-grp-pill ${localGroupFilter === 'ALL' ? 'active' : ''}" data-wifilter="ALL">
            Alle (${s.lifters.length})
          </button>
          ${groups.map(g => `
            <button type="button" class="wi-grp-pill ${String(localGroupFilter) === String(g) ? 'active' : ''}" data-wifilter="${g}">
              G${g}
            </button>
          `).join('')}
        </div>

        <div class="wi-bar-right">
          <input type="text" id="wi-search-inp" class="wi-search-compact" placeholder="Søg løfter…" value="${escapeAttr(localSearchQuery)}" />
          <button type="button" class="wi-hide-toggle ${hideCheckedIn ? 'active' : ''}" id="btn-toggle-hide-checked" title="Skjul eller vis løftere der allerede er tjekket ind">
            ${hideCheckedIn ? `Vis tjekkede ind (${checkedInCount})` : 'Skjul tjekkede ind'}
          </button>
          <div class="wi-counter-pill ${checkedInCount === scopeLifters.length && scopeLifters.length > 0 ? 'counter-all-ready' : ''}" title="Antal tjekket ind i valgt visning">
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M4 10.5l4 4L16 6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span>${checkedInCount} / ${scopeLifters.length}</span>
          </div>
        </div>
      </div>

      <div class="wi-lifters-grid">
        ${filteredLifters.length > 0 ? filteredLifters.map(l => {
          const isReady = Boolean(l.weighedIn);
          return `
            <button type="button" class="wi-lifter-card ${isReady ? 'wi-card-ready' : ''}" data-open-lifter="${l.id}">
              <div class="wi-card-head">
                <div class="wi-name-wrap">
                  <span class="wi-grp-tag">G${l.group}</span>
                  <span class="wi-lifter-name">${escapeAttr(l.name)}</span>
                </div>
                <span class="wi-status-icon ${isReady ? 'icon-ready' : 'icon-pending'}" aria-label="${isReady ? 'Tjekket ind' : 'Mangler tjek-ind'}" title="${isReady ? 'Tjekket ind' : 'Klik for weigh-in'}">
                  ${isReady ? `
                    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.8">
                      <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  ` : ''}
                </span>
              </div>
              <div class="wi-lifts-summary">
                <span>SQ1 <strong>${l.sq[0] || 0}</strong></span>
                <span>BP1 <strong>${l.bp[0] || 0}</strong></span>
                <span>DL1 <strong>${l.dl[0] || 0}</strong></span>
              </div>
            </button>
          `;
        }).join('') : `
          <div class="card muted wi-empty-state">
            ${hideCheckedIn && remainingCount === 0 && scopeLifters.length > 0
              ? `<div><strong>🎉 Alle ${scopeLifters.length} løftere er tjekket ind!</strong><div style="margin-top:0.5rem"><button type="button" class="btn btn-outline btn-sm" id="btn-show-all-again">Vis alle løftere igen</button></div></div>`
              : 'Ingen løftere matcher søgningen.'
            }
          </div>
        `}
      </div>
    </div>
  `;

  container.querySelector('#wi-session-select')?.addEventListener('change', (e) => {
    store.update(st => { st.activeWeighInId = e.target.value; });
    localGroupFilter = 'ACTIVE_WI';
    renderWeighinView(container, store);
  });

  container.querySelectorAll('[data-wifilter]').forEach(btn => {
    btn.onclick = () => {
      localGroupFilter = btn.dataset.wifilter;
      renderWeighinView(container, store);
    };
  });

  container.querySelector('#btn-toggle-hide-checked')?.addEventListener('click', () => {
    hideCheckedIn = !hideCheckedIn;
    renderWeighinView(container, store);
  });

  container.querySelector('#btn-show-all-again')?.addEventListener('click', () => {
    hideCheckedIn = false;
    renderWeighinView(container, store);
  });

  const searchInp = container.querySelector('#wi-search-inp');
  searchInp?.addEventListener('input', () => {
    localSearchQuery = searchInp.value;
    const pos = searchInp.selectionStart;
    renderWeighinView(container, store);
    const nextInp = container.querySelector('#wi-search-inp');
    if (nextInp) {
      nextInp.focus();
      nextInp.setSelectionRange(pos, pos);
    }
  });

  container.querySelectorAll('[data-open-lifter]').forEach(card => {
    card.onclick = () => {
      openWeighInModal(store, card.dataset.openLifter, () => renderWeighinView(container, store));
    };
  });
}

function openWeighInModal(store, lifterId, onAfterSave) {
  const l = store.state.lifters.find(x => x.id === lifterId);
  if (!l) return;

  const hasRackValues = Boolean((l.rackSQ && String(l.rackSQ).trim()) || (l.rackBP && String(l.rackBP).trim()));

  const renderOpenerCard = (title, code, weightVal, statusVal) => {
    const locked = statusVal === 'good' || statusVal === 'bad';
    return `
      <div class="wi-opener-card">
        <label>${title}</label>
        ${!locked ? `
          <div class="wi-opener-stepper">
            <button type="button" class="wi-step-btn" data-wistep="${code}:-2.5" aria-label="Minus 2,5 kg">−</button>
            <input type="number" step="2.5" class="wi-opener-inp" id="wi_${code}_0" value="${weightVal > 0 ? weightVal : ''}" placeholder="kg" />
            <button type="button" class="wi-step-btn" data-wistep="${code}:2.5" aria-label="Plus 2,5 kg">+</button>
          </div>
        ` : `
          <div class="ss-locked-val">${weightVal} kg (${statusVal === 'good' ? '✓' : '✕'})</div>
        `}
      </div>
    `;
  };

  openGlobalModal(`
    <div class="modal-card modal-wi-checkin">
      <div class="modal-head-row">
        <div class="wi-modal-title-row">
          <span class="wi-grp-tag">G${l.group}</span>
          <h3>${escapeAttr(l.name)}</h3>
        </div>
        <span class="wi-status-icon ${l.weighedIn ? 'icon-ready' : 'icon-pending'}" title="${l.weighedIn ? 'Tjekket ind' : 'Ikke tjekket ind endnu'}">
          ${l.weighedIn ? `
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.8">
              <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          ` : ''}
        </span>
      </div>

      <div class="wi-bw-highlight">
        <label for="wi_bw">Kropsvægt (kg)</label>
        <input type="number" step="0.1" id="wi_bw" value="${l.bw > 0 ? l.bw : ''}" placeholder="Indtast kg…" />
      </div>

      <div class="quick-section-label">Startvægte — 1. forsøg (kg)</div>
      <div class="wi-openers-grid">
        ${renderOpenerCard('Squat', 'SQ', l.sq[0] || 0, l.sqStatus[0])}
        ${renderOpenerCard('Bænkpres', 'BP', l.bp[0] || 0, l.bpStatus[0])}
        ${renderOpenerCard('Dødløft', 'DL', l.dl[0] || 0, l.dlStatus[0])}
      </div>

      <div class="wi-rack-toggle-wrap">
        <button type="button" class="btn-link-toggle" id="btn-toggle-rack">
          ${hasRackValues ? '▾ Skjul rack-højde' : '▸ Tilføj rack-højde (Squat / Bænk)'}
        </button>
        <div id="wi-rack-drawer" class="wi-rack-drawer ${hasRackValues ? '' : 'hidden'}">
          <div class="form-row-inline" style="margin-bottom:0">
            <div>
              <label class="muted" style="font-size:0.78rem;font-weight:700">Rack-højde Squat</label>
              <input type="text" id="wi_racksq" value="${escapeAttr(l.rackSQ || '')}" placeholder="Fx 12" />
            </div>
            <div>
              <label class="muted" style="font-size:0.78rem;font-weight:700">Rack-højde Bænkpres</label>
              <input type="text" id="wi_rackbp" value="${escapeAttr(l.rackBP || '')}" placeholder="Fx 5" />
            </div>
          </div>
        </div>
      </div>

      <div class="modal-actions ss-modal-actions">
        ${l.weighedIn ? `
          <button type="button" class="btn btn-outline btn-sm text-danger" id="wi-uncheck">Fortryd tjek-ind</button>
        ` : '<span></span>'}
        <div class="btn-row">
          <button type="button" class="btn btn-outline" id="wi-cancel">Luk</button>
          <button type="button" class="btn btn-good btn-lg" id="wi-save">✓ Tjek ind & Gem</button>
        </div>
      </div>
    </div>
  `, (root) => {
    root.querySelectorAll('[data-wistep]').forEach(btn => {
      btn.onclick = () => {
        const [code, deltaStr] = btn.dataset.wistep.split(':');
        const inp = root.querySelector(`#wi_${code}_0`);
        if (!inp) return;
        const cur = parseFloat(String(inp.value).replace(',', '.')) || 20;
        inp.value = Math.max(0, cur + parseFloat(deltaStr));
      };
    });

    const rackDrawer = root.querySelector('#wi-rack-drawer');
    const rackBtn = root.querySelector('#btn-toggle-rack');
    rackBtn.onclick = () => {
      const nowHidden = rackDrawer.classList.toggle('hidden');
      rackBtn.textContent = nowHidden ? '▸ Tilføj rack-højde (Squat / Bænk)' : '▾ Skjul rack-højde';
    };

    root.querySelector('#wi-cancel').onclick = () => closeGlobalModal();

    root.querySelector('#wi-uncheck')?.addEventListener('click', () => {
      store.confirmWeighInAndAttempts(lifterId, { weighedIn: false });
      closeGlobalModal();
      if (onAfterSave) onAfterSave();
    });

    root.querySelector('#wi-save').onclick = () => {
      const parseVal = (sel) => {
        const el = root.querySelector(sel);
        if (!el) return undefined;
        if (el.value.trim() === '') return 0;
        return parseFloat(el.value.replace(',', '.')) || 0;
      };

      store.confirmWeighInAndAttempts(lifterId, {
        bw: parseVal('#wi_bw'),
        rackSQ: root.querySelector('#wi_racksq').value,
        rackBP: root.querySelector('#wi_rackbp').value,
        weighedIn: true,
        SQ: [parseVal('#wi_SQ_0'), undefined, undefined],
        BP: [parseVal('#wi_BP_0'), undefined, undefined],
        DL: [parseVal('#wi_DL_0'), undefined, undefined]
      });

      closeGlobalModal();
      if (onAfterSave) onAfterSave();
    };
  });
}
