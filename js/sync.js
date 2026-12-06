const MULTI_STORAGE_KEY = 'vih_powerlifting_multi_v3';
const LEGACY_KEY_V2 = 'vih_powerlifting_state_v2';
const CHANNEL_NAME = 'vih_powerlifting_channel_v3';

export class RealtimeSync {
  constructor(onRemoteUpdate, onStatusChange = null) {
    this.onRemoteUpdate = onRemoteUpdate;
    this.onStatusChange = onStatusChange;
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
    this.eventSource = null;
    this.cloudDebounceTimer = null;

    this.connectionStatus = {
      state: 'off', // 'off' | 'connecting' | 'online' | 'error'
      latencyMs: null,
      message: 'Cloud Sync er slået fra — kører lokalt.',
      lastSyncedAt: null,
      roomCode: ''
    };

    if (this.channel) {
      this.channel.onmessage = (ev) => {
        if (ev.data && ev.data.type === 'MULTI_STATE_UPDATE') {
          this.onRemoteUpdate(ev.data.payload, 'broadcast');
        } else if (ev.data && ev.data.type === 'JUDGE_SIGNAL') {
          this.onRemoteUpdate(ev.data.payload, 'broadcast-judge');
        }
      };
    }

    window.addEventListener('storage', (ev) => {
      if (ev.key === MULTI_STORAGE_KEY && ev.newValue) {
        try {
          this.onRemoteUpdate(JSON.parse(ev.newValue), 'storage');
        } catch (_) {}
      }
    });
  }

  setStatus(patch) {
    const prevState = this.connectionStatus.state;
    const prevMsg = this.connectionStatus.message;
    const prevLat = this.connectionStatus.latencyMs;
    this.connectionStatus = { ...this.connectionStatus, ...patch };
    if (
      this.onStatusChange &&
      (prevState !== this.connectionStatus.state || prevMsg !== this.connectionStatus.message || prevLat !== this.connectionStatus.latencyMs)
    ) {
      this.onStatusChange(this.connectionStatus);
    }
  }

  loadLocalMulti() {
    try {
      const raw = localStorage.getItem(MULTI_STORAGE_KEY);
      if (raw) return JSON.parse(raw);

      const legacy = localStorage.getItem(LEGACY_KEY_V2);
      if (legacy) {
        const parsedLegacy = JSON.parse(legacy);
        const id = parsedLegacy.id || 'meet_default';
        parsedLegacy.id = id;
        return {
          activeMeetId: id,
          meets: { [id]: parsedLegacy }
        };
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  saveAndBroadcast(multiData, activeMeet, pushCloud = true, debounceCloudMs = 0) {
    try {
      if (activeMeet) {
        activeMeet.updatedAt = Date.now();
      }
      localStorage.setItem(MULTI_STORAGE_KEY, JSON.stringify(multiData));
      if (this.channel) {
        this.channel.postMessage({ type: 'MULTI_STATE_UPDATE', payload: multiData });
      }
      if (pushCloud && activeMeet?.cloud?.enabled && activeMeet?.cloud?.databaseUrl) {
        if (debounceCloudMs > 0) {
          clearTimeout(this.cloudDebounceTimer);
          this.cloudDebounceTimer = setTimeout(() => {
            this.pushToFirebase(activeMeet);
          }, debounceCloudMs);
        } else {
          clearTimeout(this.cloudDebounceTimer);
          this.pushToFirebase(activeMeet);
        }
      }
    } catch (e) {
      console.error('Fejl ved gemning:', e);
    }
  }

  broadcastJudgeSignalLocal(meetId, position, signalObj) {
    if (this.channel) {
      this.channel.postMessage({
        type: 'JUDGE_SIGNAL',
        payload: { meetId, position, signalObj }
      });
    }
  }

  getFirebaseEndpoint(cloud, subPath = '') {
    const cleanUrl = (cloud.databaseUrl || '').trim().replace(/\/+$/, '');
    const room = (cloud.roomCode || 'vih-default').replace(/[^a-zA-Z0-9_-]/g, '');
    const authParam = cloud.secretToken ? `?auth=${encodeURIComponent(cloud.secretToken.trim())}` : '';
    return `${cleanUrl}/meets/${room}${subPath}.json${authParam}`;
  }

  async testConnection(cloud) {
    const rawUrl = (cloud?.databaseUrl || '').trim();
    if (!rawUrl) {
      const msg = 'Mangler Firebase Realtime Database URL.';
      if (cloud?.enabled) this.setStatus({ state: 'error', latencyMs: null, message: msg });
      return { ok: false, message: msg };
    }
    if (!rawUrl.startsWith('https://')) {
      const msg = 'URL skal starte med https:// (fx https://dit-projekt.europe-west1.firebasedatabase.app).';
      if (cloud?.enabled) this.setStatus({ state: 'error', latencyMs: null, message: msg });
      return { ok: false, message: msg };
    }
    if (rawUrl.includes('console.firebase.google.com')) {
      const msg = 'Du har indsat linket til Firebase-konsollen. Kopiér i stedet selve databasens URL (slutter på .firebasedatabase.app eller .firebaseio.com).';
      if (cloud?.enabled) this.setStatus({ state: 'error', latencyMs: null, message: msg });
      return { ok: false, message: msg };
    }

    if (cloud?.enabled) {
      this.setStatus({ state: 'connecting', message: 'Tester forbindelse til Firebase…', roomCode: cloud.roomCode || 'vih-default' });
    }

    const endpoint = this.getFirebaseEndpoint(cloud, '/_connectionTest');
    const started = performance.now();
    const probeValue = { ping: Date.now() };

    try {
      const putRes = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(probeValue)
      });

      if (!putRes.ok) {
        let msg = `Firebase svarede med fejl (${putRes.status} ${putRes.statusText}).`;
        if (putRes.status === 401 || putRes.status === 403) {
          msg = `Adgang nægtet (${putRes.status}): Tjek at din Sikkerheds-token (Database secret) er korrekt.`;
        } else if (putRes.status === 404) {
          msg = 'Database ikke fundet (404): Tjek at din Database URL er kopieret rigtigt.';
        }
        if (cloud?.enabled) this.setStatus({ state: 'error', latencyMs: null, message: msg });
        return { ok: false, message: msg };
      }

      const getRes = await fetch(endpoint);
      if (!getRes.ok) {
        const msg = `Kunne skrive, men ikke læse (${getRes.status}).`;
        if (cloud?.enabled) this.setStatus({ state: 'error', latencyMs: null, message: msg });
        return { ok: false, message: msg };
      }

      const data = await getRes.json();
      const ms = Math.round(performance.now() - started);
      if (data && data.ping === probeValue.ping) {
        const okMsg = `Hul igennem! Live synkronisering aktiv (Rum: ${cloud.roomCode || 'vih-default'}).`;
        if (cloud?.enabled) {
          this.setStatus({
            state: 'online',
            latencyMs: ms,
            message: okMsg,
            lastSyncedAt: Date.now(),
            roomCode: cloud.roomCode || 'vih-default'
          });
        }
        return { ok: true, latencyMs: ms, message: okMsg };
      }
      const fallbackMsg = 'Uventet svar fra databasen — tjek URL.';
      if (cloud?.enabled) this.setStatus({ state: 'error', latencyMs: null, message: fallbackMsg });
      return { ok: false, message: fallbackMsg };
    } catch (_) {
      const netMsg = 'Kunne ikke kontakte Firebase. Tjek internetforbindelsen og at Database URL er stavet rigtigt.';
      if (cloud?.enabled) this.setStatus({ state: 'error', latencyMs: null, message: netMsg });
      return { ok: false, message: netMsg };
    }
  }

  connectFirebase(cloud) {
    this.disconnectFirebase(false);
    if (!cloud?.enabled || !cloud?.databaseUrl) {
      this.setStatus({
        state: 'off',
        latencyMs: null,
        message: 'Cloud Sync er slået fra — kører kun lokalt i denne browser.',
        roomCode: cloud?.roomCode || ''
      });
      return;
    }

    this.setStatus({
      state: 'connecting',
      message: 'Forbinder til Firebase Realtime Database…',
      roomCode: cloud.roomCode || 'vih-default'
    });

    try {
      const url = this.getFirebaseEndpoint(cloud);
      this.eventSource = new EventSource(url);

      this.eventSource.onopen = () => {
        this.setStatus({
          state: 'online',
          message: `Hul igennem! Forbundet til rum "${cloud.roomCode || 'vih-default'}".`,
          lastSyncedAt: Date.now(),
          roomCode: cloud.roomCode || 'vih-default'
        });
      };

      this.eventSource.onerror = () => {
        // Hvis EventSource lukkes helt ned pga. auth/URL fejl, vis fejlstatus
        if (!this.eventSource || this.eventSource.readyState === EventSource.CLOSED) {
          this.setStatus({
            state: 'error',
            latencyMs: null,
            message: 'Forbindelsen til Firebase blev afbrudt eller afvist. Tjek URL og token.'
          });
        }
      };

      const handleEvent = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (!payload) return;
          this.setStatus({ state: 'online', lastSyncedAt: Date.now() });
          if (payload.path === '/') {
            if (payload.data !== null) {
              this.onRemoteUpdate(payload.data, 'firebase-full');
            }
          } else if (!payload.path.startsWith('/_connectionTest')) {
            this.onRemoteUpdate({ partialPath: payload.path, partialData: payload.data }, 'firebase-partial');
          }
        } catch (_) {}
      };

      this.eventSource.addEventListener('put', handleEvent);
      this.eventSource.addEventListener('patch', handleEvent);

      // Verificér også skriveadgang + mål ping i baggrunden ved opstart
      this.testConnection(cloud).catch(() => {});
    } catch (err) {
      console.warn('Kunne ikke åbne Firebase forbindelse:', err);
      this.setStatus({
        state: 'error',
        latencyMs: null,
        message: 'Kunne ikke oprette forbindelse til Firebase.'
      });
    }
  }

  disconnectFirebase(markOff = true) {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    if (markOff) {
      this.setStatus({
        state: 'off',
        latencyMs: null,
        message: 'Cloud Sync er slået fra — kører lokalt.'
      });
    }
  }

  async pushToFirebase(meetState) {
    if (!meetState?.cloud?.enabled || !meetState?.cloud?.databaseUrl) return;
    try {
      const started = performance.now();
      const url = this.getFirebaseEndpoint(meetState.cloud);
      const res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...meetState, updatedAt: Date.now() })
      });
      if (res.ok) {
        this.setStatus({
          state: 'online',
          latencyMs: Math.round(performance.now() - started),
          lastSyncedAt: Date.now(),
          message: `Hul igennem! Live synkronisering aktiv (Rum: ${meetState.cloud.roomCode || 'vih-default'}).`
        });
      } else {
        this.setStatus({
          state: 'error',
          message: `Synkroniseringsfejl (${res.status}): Tjek URL og token under Cloud Sync.`
        });
      }
    } catch (err) {
      console.warn('Firebase push fejlede:', err);
      this.setStatus({
        state: 'error',
        message: 'Netværksfejl — kunne ikke synkronisere til Firebase (gemt lokalt).'
      });
    }
  }

  async sendJudgeSignal(cloud, position, signalObj) {
    if (cloud?.enabled && cloud?.databaseUrl) {
      try {
        const url = this.getFirebaseEndpoint(cloud, `/referees/${position}`);
        await fetch(url, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(signalObj)
        });
      } catch (e) {
        console.warn('Fejl ved afsendelse af dommersignal:', e);
      }
    }
  }

  async clearCloudData(cloud) {
    if (!cloud?.databaseUrl) return;
    const url = this.getFirebaseEndpoint(cloud);
    await fetch(url, { method: 'DELETE' });
  }
}
