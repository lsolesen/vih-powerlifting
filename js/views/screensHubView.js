import { renderQRCodeSVG } from '../lib/qrcode.js';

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
      desc: 'Storskærm med aktuel løfter, resultat-tabel, køer og de 3 store dommerlamper.',
      url: buildUrl({ view: 'projector' })
    },
    {
      id: 'loader',
      icon: '🏋️',
      title: 'Bar Loader (Spottere)',
      desc: 'Kæmpe kg-tal, rack-højde og IPF-farvet visuel tegning af skiverne på stangen.',
      url: buildUrl({ view: 'loader' })
    },
    {
      id: 'attempt',
      icon: '📱',
      title: 'Vælg Næste Vægt (iPad)',
      desc: 'Til bordet hvor løfterne selv trykker næste vægt ind inden 60 sekunder.',
      url: buildUrl({ view: 'attempt' })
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
          <h2>Eksterne Skærme & Enheder</h2>
          <p class="muted">
            Åbn skærmene i et nyt vindue (fx til projektor via HDMI) eller scan QR-koderne direkte med kameraet på jeres iPads.
            ${s.cloud.enabled
              ? `<span class="text-success"><strong> • Cloud Sync aktiv (${s.cloud.roomCode})</strong></span>`
              : `<span class="text-warning"><strong> • Kører lokalt (Slå Firebase til under Indstillinger når fysiske iPads skal kobles på)</strong></span>`
            }
          </p>
        </div>
      </div>

      <h3 class="section-label">Dommer-iPads (Scan QR med kameraet)</h3>
      <div class="qr-grid three-cols">
        ${judgeScreens.map(j => `
          <div class="card qr-card">
            <div class="qr-card-top">
              <h3>${j.title}</h3>
              <span class="ref-pill ${j.voted ? 'ref-voted' : ''}">${j.voted ? 'Har trykket ✓' : 'Klar'}</span>
            </div>
            <div class="qr-canvas-box">${renderQRCodeSVG(j.url, 175)}</div>
            <div class="qr-card-actions">
              <a href="${j.url}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Åbn i nyt vindue ↗</a>
              <button class="btn btn-outline btn-sm" data-open-here="${j.view}:${j.pos}">Vis her</button>
            </div>
          </div>
        `).join('')}
      </div>

      <h3 class="section-label mt-lg">Stævneskærme (Projektor, Loader & Vægtvalg)</h3>
      <div class="qr-grid four-cols">
        ${displayScreens.map(d => `
          <div class="card qr-card">
            <div class="screen-icon-title">
              <span class="screen-emoji">${d.icon}</span>
              <h3>${d.title}</h3>
            </div>
            <p class="muted screen-desc">${d.desc}</p>
            <div class="qr-canvas-box">${renderQRCodeSVG(d.url, 155)}</div>
            <div class="qr-card-actions">
              <a href="${d.url}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Åbn i nyt vindue ↗</a>
              <button class="btn btn-outline btn-sm" data-open-here="${d.id}:">Vis her</button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-open-here]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [view, pos] = btn.dataset.openHere.split(':');
      onOpenSameTab(view, pos ? { pos } : {});
    });
  });
}
