const MULTI_STORAGE_KEY = 'vih_powerlifting_multi_v3';
const LEGACY_KEY_V2 = 'vih_powerlifting_state_v2';
const CHANNEL_NAME = 'vih_powerlifting_channel_v3';

export class RealtimeSync {
  constructor(onRemoteUpdate) {
    this.onRemoteUpdate = onRemoteUpdate;
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
    this.eventSource = null;
    this.cloudDebounceTimer = null;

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
      return { ok: false, message: 'Mangler Firebase Realtime Database URL.' };
    }
    if (!rawUrl.startsWith('https://')) {
      return { ok: false, message: 'URL skal starte med https:// (fx https://dit-projekt.europe-west1.firebasedatabase.app).' };
    }
    if (rawUrl.includes('console.firebase.google.com')) {
      return { ok: false, message: 'Du har indsat linket til Firebase-konsollen. Kopiér i stedet selve databasens URL (slutter på .firebasedatabase.app eller .firebaseio.com).' };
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
        if (putRes.status === 401 || putRes.status === 403) {
          return {
            ok: false,
            message: `Adgang nægtet (${putRes.status}): Tjek at din Sikkerheds-token (Database secret) er korrekt.`
          };
        }
        if (putRes.status === 404) {
          return {
            ok: false,
            message: 'Database ikke fundet (404): Tjek at din Database URL er kopieret rigtigt.'
          };
        }
        return {
          ok: false,
          message: `Firebase svarede med fejl (${putRes.status} ${putRes.statusText}).`
        };
      }

      const getRes = await fetch(endpoint);
      if (!getRes.ok) {
        return { ok: false, message: `Kunne skrive, men ikke læse (${getRes.status}).` };
      }

      const data = await getRes.json();
      const ms = Math.round(performance.now() - started);
      if (data && data.ping === probeValue.ping) {
        return {
          ok: true,
          latencyMs: ms,
          message: `Hul igennem! Forbundet til Firebase (Rum: ${cloud.roomCode || 'vih-default'} • svar på ${ms} ms).`
        };
      }
      return { ok: false, message: 'Uventet svar fra databasen — tjek URL.' };
    } catch (_) {
      return {
        ok: false,
        message: 'Kunne ikke kontakte Firebase. Tjek internetforbindelsen og at Database URL er stavet rigtigt.'
      };
    }
  }

  connectFirebase(cloud) {
    this.disconnectFirebase();
    if (!cloud?.enabled || !cloud?.databaseUrl) return;

    try {
      const url = this.getFirebaseEndpoint(cloud);
      this.eventSource = new EventSource(url);

      const handleEvent = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (!payload) return;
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
    } catch (err) {
      console.warn('Kunne ikke åbne Firebase forbindelse:', err);
    }
  }

  disconnectFirebase() {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  async pushToFirebase(meetState) {
    if (!meetState?.cloud?.enabled || !meetState?.cloud?.databaseUrl) return;
    try {
      const url = this.getFirebaseEndpoint(meetState.cloud);
      await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...meetState, updatedAt: Date.now() })
      });
    } catch (err) {
      console.warn('Firebase push fejlede:', err);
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
