import { renderQRCodeSVG } from '../lib/qrcode.js';

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      // Fallback herunder hvis browseren kræver HTTPS
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {}
  document.body.removeChild(ta);
  return ok;
}

export function renderScreensHubView(container, store, onOpenSameTab) {
  const s = store.state;
  const baseUrl = `${window.location.origin}${window.location.pathname}`;

  const buildUrl = (paramsObj) => {
    const p = new URLSearchParams(paramsObj);
    if (s.cloud.enabled && s.cloud.databaseUrl) {
      p.set('db', s.cloud.databaseUrl);
      p.set('room', s.cloud.roomCode);
      if (s.cloud.secretToken) p.set('token', s.cloud.secretToken);
    }
    return `${baseUrl}?${p.toString()}`;
  };

  const displayScreens = [
    {
      id: 'projector',
      icon: '📽️',
      title: 'Projektorskærm (Publikum)',
      desc: 'Viser Dagens Program, Live Konkurrence eller Resultater/Præmieskammel styret direkte fra Styrepulten.',
      url: buildUrl({ view: 'projector' })
    },
    {
      id: 'results',
      icon: '🏆',
      title: 'Resultatside (Live Stilling)',
      desc: 'Samlet resultat- og præmieliste fordelt på valgt pointsystem, vægtklasse, køn, DOTS eller rå total.',
      url: buildUrl({ view: 'results', kiosk: '1' })
    },
    {
      id: 'weighin',
      icon: '⚖️',
      title: 'Weigh-in & Løfter-opslag (iPad)',
      desc: 'Selvbetjening før og under stævnet: Elever klikker på eget navn, tjekker ind med kropsvægt og retter start-/næste vægte.',
      url: buildUrl({ view: 'weighin' })
    },
    {
      id: 'attempt',
      icon: '📱',
      title: '60s Næste Vægt (iPad)',
      desc: 'Hurtigskærm ved udgangen fra platformen, hvor løfteren automatisk dukker op med 60 sekunders nedtælling.',
      url: buildUrl({ view: 'attempt' })
    },
    {
      id: 'loader',
      icon: '🏋️',
      title: 'Bar Loader (Spottere)',
      desc: 'Kæmpe kg-tal, rack-højde og visuel tegning af skiverne på stangen i jeres valgte farver.',
      url: buildUrl({ view: 'loader' })
    },
    {
      id: 'simplified',
      icon: '⚡',
      title: 'Simplified Styring',
      desc: 'Forenklet alt-i-én dommerbordsskærm med store Good/No lift-knapper + næste vægt.',
      url: buildUrl({ view: 'simplified' })
    }
  ];

  const judgeScreens = [
    {
      id: 'judge-left',
      view: 'judge',
      pos: 'left',
      title: 'Venstre Dommer',
      voted: Boolean(s.referees.left?.decision),
      url: buildUrl({ view: 'judge', pos: 'left' })
    },
    {
      id: 'judge-chief',
      view: 'judge',
      pos: 'chief',
      title: 'Hoveddommer (Chief)',
      voted: Boolean(s.referees.chief?.decision),
      url: buildUrl({ view: 'judge', pos: 'chief' })
    },
    {
      id: 'judge-right',
      view: 'judge',
      pos: 'right',
      title: 'Højre Dommer',
      voted: Boolean(s.referees.right?.decision),
      url: buildUrl({ view: 'judge', pos: 'right' })
    }
  ];

  container.innerHTML = `
    <div class="screens-hub">
      <div class="card hub-intro-card">
        <div>
          <h2>Eksterne Skærme & iPads</h2>
          <p class="muted">
            <strong>Klik direkte på en QR-kode</strong> (eller <em>Kopiér link</em>) for at kopiere det fulde link inkl. sikkerhedstoken — perfekt til projektoren eller lokal test i et andet vindue.
            ${s.cloud.enabled
              ? `<span class="text-success"><strong> • Cloud Sync aktiv (${s.cloud.roomCode})</strong></span>`
              : `<span class="text-warning"><strong> • Kører lokalt (Slå Firebase til under Indstillinger når fysiske iPads/projektor-PC skal kobles på)</strong></span>`
            }
          </p>
        </div>
      </div>

      <h3 class="section-label">Dommer-iPads (Scan QR med kameraet eller klik på QR for at kopiere link)</h3>
      <div class="qr-grid three-cols">
        ${judgeScreens.map(j => `
          <div class="card qr-card">
            <div class="qr-card-top">
              <h3>${j.title}</h3>
              <span class="ref-pill ${j.voted ? 'ref-voted' : ''}">${j.voted ? 'Har trykket ✓' : 'Klar'}</span>
            </div>
            <button type="button" class="qr-canvas-box qr-copy-trigger" data-copy-url="${escapeAttr(j.url)}" title="Klik for at kopiere linket til udklipsholderen">
              ${renderQRCodeSVG(j.url, 175)}
              <span class="qr-hover-badge">📋 Klik for at kopiere link</span>
            </button>
            <div class="qr-card-actions">
              <button type="button" class="btn btn-outline btn-sm" data-copy-btn="${escapeAttr(j.url)}">📋 Kopiér link</button>
              <a href="${escapeAttr(j.url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Åbn i nyt vindue ↗</a>
              <button type="button" class="btn btn-outline btn-sm" data-open-here="${j.view}:${j.pos}">Vis her</button>
            </div>
          </div>
        `).join('')}
      </div>

      <h3 class="section-label mt-lg">Stævneskærme (Projektor, Weigh-in / Opslag, Loader & Vægtvalg)</h3>
      <div class="qr-grid four-cols">
        ${displayScreens.map(d => `
          <div class="card qr-card">
            <div class="screen-icon-title">
              <span class="screen-emoji">${d.icon}</span>
              <h3>${d.title}</h3>
            </div>
            <p class="muted screen-desc">${d.desc}</p>
            <button type="button" class="qr-canvas-box qr-copy-trigger" data-copy-url="${escapeAttr(d.url)}" title="Klik for at kopiere linket til udklipsholderen">
              ${renderQRCodeSVG(d.url, 155)}
              <span class="qr-hover-badge">📋 Klik for at kopiere link</span>
            </button>
            <div class="qr-card-actions">
              <button type="button" class="btn btn-outline btn-sm" data-copy-btn="${escapeAttr(d.url)}">📋 Kopiér link</button>
              <a href="${escapeAttr(d.url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Åbn i nyt vindue ↗</a>
              <button type="button" class="btn btn-outline btn-sm" data-open-here="${d.id}:">Vis her</button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  // Klik direkte på selve QR-koden kopierer linket med tydelig grøn kvittering!
  container.querySelectorAll('[data-copy-url]').forEach(qrBtn => {
    qrBtn.addEventListener('click', async () => {
      const url = qrBtn.dataset.copyUrl;
      await copyTextToClipboard(url);
      const badge = qrBtn.querySelector('.qr-hover-badge');
      const cardCopyBtn = qrBtn.closest('.qr-card')?.querySelector('[data-copy-btn]');

      qrBtn.classList.add('qr-copied');
      if (badge) badge.textContent = '✓ Link kopieret!';
      if (cardCopyBtn) {
        cardCopyBtn.textContent = '✓ Kopieret!';
        cardCopyBtn.classList.add('btn-good');
        cardCopyBtn.classList.remove('btn-outline');
      }

      setTimeout(() => {
        qrBtn.classList.remove('qr-copied');
        if (badge) badge.textContent = '📋 Klik for at kopiere link';
        if (cardCopyBtn) {
          cardCopyBtn.textContent = '📋 Kopiér link';
          cardCopyBtn.classList.remove('btn-good');
          cardCopyBtn.classList.add('btn-outline');
        }
      }, 1800);
    });
  });

  // Dedikeret "📋 Kopiér link"-knap under hvert kort (især nemt til projektor-computeren)
  container.querySelectorAll('[data-copy-btn]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const url = btn.dataset.copyBtn;
      await copyTextToClipboard(url);
      const qrBox = btn.closest('.qr-card')?.querySelector('.qr-copy-trigger');
      const badge = qrBox?.querySelector('.qr-hover-badge');

      btn.textContent = '✓ Kopieret!';
      btn.classList.add('btn-good');
      btn.classList.remove('btn-outline');
      if (qrBox) qrBox.classList.add('qr-copied');
      if (badge) badge.textContent = '✓ Link kopieret!';

      setTimeout(() => {
        btn.textContent = '📋 Kopiér link';
        btn.classList.remove('btn-good');
        btn.classList.add('btn-outline');
        if (qrBox) qrBox.classList.remove('qr-copied');
        if (badge) badge.textContent = '📋 Klik for at kopiere link';
      }, 1800);
    });
  });

  container.querySelectorAll('[data-open-here]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [view, pos] = btn.dataset.openHere.split(':');
      onOpenSameTab(view, pos ? { pos } : (view === "results" ? { kiosk: "1" } : {}));
    });
  });
}
