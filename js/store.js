import { DEFAULT_PLATES } from './logic/plates.js';
import { parseVIHSpreadsheet, SAMPLE_VIH_TSV } from './logic/importer.js';
import { getQueueForGroup, getDisciplineData, getDL3ChangeConstraints } from './logic/order.js';
import { RealtimeSync } from './sync.js';

export const REVEAL_HOLD_MS = 7000;

export function generateDefaultSchedule(groups = [1, 2, 3, 4]) {
  const gList = (groups && groups.length > 0)
    ? [...new Set(groups.map(Number))].sort((a, b) => a - b)
    : [1, 2, 3, 4];

  // Skabelon til 3 grupper (tilpasset fast frokost kl. 12.45 - 13.15)
  if (gList.length === 3) {
    const [g1, g2, g3] = gList;
    return [
      { id: 'sch_setup', time: '10:15', type: 'break', title: 'Opstilling (Setting up)', discipline: '', groups: [] },
      { id: 'sch_wi_all', time: '10:30', type: 'weighin', title: 'Weigh-in', discipline: '', groups: [g1, g2, g3] },

      { id: `sch_sq_g${g1}`, time: '11:00', type: 'lift', title: `Squat (G${g1})`, discipline: 'SQ', groups: [g1] },
      { id: `sch_sq_g${g2}`, time: '11:30', type: 'lift', title: `Squat (G${g2})`, discipline: 'SQ', groups: [g2] },
      { id: `sch_sq_g${g3}`, time: '12:00', type: 'lift', title: `Squat (G${g3})`, discipline: 'SQ', groups: [g3] },

      { id: 'sch_lunch', time: '12:45', type: 'break', title: 'Frokost / Lunch (12.45 - 13.15)', discipline: '', groups: [] },

      { id: `sch_bp_g${g1}`, time: '13:45', type: 'lift', title: `Bænkpres (G${g1})`, discipline: 'BP', groups: [g1] },
      { id: `sch_bp_g${g2}`, time: '14:15', type: 'lift', title: `Bænkpres (G${g2})`, discipline: 'BP', groups: [g2] },
      { id: `sch_bp_g${g3}`, time: '14:40', type: 'lift', title: `Bænkpres (G${g3})`, discipline: 'BP', groups: [g3] },

      { id: `sch_dl_g${g1}`, time: '15:15', type: 'lift', title: `Dødløft (G${g1})`, discipline: 'DL', groups: [g1] },
      { id: `sch_dl_g${g2}`, time: '15:40', type: 'lift', title: `Dødløft (G${g2})`, discipline: 'DL', groups: [g2] },
      { id: `sch_dl_g${g3}`, time: '16:05', type: 'lift', title: `Dødløft (G${g3})`, discipline: 'DL', groups: [g3] },

      { id: 'sch_cleanup', time: '16:35', type: 'break', title: 'Pakke ned (Cleaning up)', discipline: '', groups: [] }
    ];
  }

  // Standard: Præcis jeres gennemtestede 4-gruppers program fra i år
  const [g1 = 1, g2 = 2, g3 = 3, g4 = 4] = gList;
  return [
    { id: 'sch_setup', time: '10:00', type: 'break', title: 'Opstilling (Setting up)', discipline: '', groups: [] },
    { id: 'sch_wi_all', time: '10:15', type: 'weighin', title: 'Weigh-in', discipline: '', groups: [...gList] },

    { id: `sch_sq_g${g1}`, time: '10:45', type: 'lift', title: `Squat (G${g1})`, discipline: 'SQ', groups: [g1] },
    { id: `sch_sq_g${g2}`, time: '11:10', type: 'lift', title: `Squat (G${g2})`, discipline: 'SQ', groups: [g2] },
    { id: `sch_sq_g${g3}`, time: '11:35', type: 'lift', title: `Squat (G${g3})`, discipline: 'SQ', groups: [g3] },
    { id: `sch_sq_g${g4}`, time: '12:05', type: 'lift', title: `Squat (G${g4})`, discipline: 'SQ', groups: [g4] },

    { id: 'sch_lunch', time: '12:45', type: 'break', title: 'Frokost / Lunch (12.45 - 13.15)', discipline: '', groups: [] },

    { id: `sch_bp_g${g1}`, time: '13:45', type: 'lift', title: `Bænkpres (G${g1})`, discipline: 'BP', groups: [g1] },
    { id: `sch_bp_g${g2}`, time: '14:10', type: 'lift', title: `Bænkpres (G${g2})`, discipline: 'BP', groups: [g2] },
    { id: `sch_bp_g${g3}`, time: '14:30', type: 'lift', title: `Bænkpres (G${g3})`, discipline: 'BP', groups: [g3] },
    { id: `sch_bp_g${g4}`, time: '14:55', type: 'lift', title: `Bænkpres (G${g4})`, discipline: 'BP', groups: [g4] },

    { id: `sch_dl_g${g1}`, time: '15:30', type: 'lift', title: `Dødløft (G${g1})`, discipline: 'DL', groups: [g1] },
    { id: `sch_dl_g${g2}`, time: '15:50', type: 'lift', title: `Dødløft (G${g2})`, discipline: 'DL', groups: [g2] },
    { id: `sch_dl_g${g3}`, time: '16:10', type: 'lift', title: `Dødløft (G${g3})`, discipline: 'DL', groups: [g3] },
    { id: `sch_dl_g${g4}`, time: '16:30', type: 'lift', title: `Dødløft (G${g4})`, discipline: 'DL', groups: [g4] },

    { id: 'sch_cleanup', time: '17:00', type: 'break', title: 'Pakke ned (Cleaning up)', discipline: '', groups: [] }
  ];
}

export function createMeetState({
  id,
  meetName = 'Nyt Styrkeløftstævne',
  baseSettings = null,
  includeSampleLifters = false
} = {}) {
  const meetId = id || 'meet_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
  const lifters = includeSampleLifters ? parseVIHSpreadsheet(SAMPLE_VIH_TSV) : [];
  const groups = Array.from(new Set(lifters.map(l => Number(l.group) || 1))).sort((a, b) => a - b);

  return {
    id: meetId,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    meetName,
    currentGroup: 1,
    currentDiscipline: 'SQ',
    projectorMode: 'competition', // 'competition' | 'schedule' | 'results'
    resultsConfig: { groupBy: 'overall', sortBy: 'selected', sexFilter: 'ALL', showAllAttempts: false, showPodium: true, useForecast: false },
    activeScheduleId: null,
    activeWeighInId: 'ALL',
    roundCountdownEnd: null, // timestamp ms til runde-start nedtælling i nederste højre hjørne
    roundCountdownLabel: '', // fx "Kl. 10:30"
    barLoaded: false,
    liftTimerEnd: null,
    schedule: generateDefaultSchedule(groups.length ? groups : [1, 2, 3, 4]),
    settings: baseSettings ? structuredClone(baseSettings) : {
      theme: 'dark',
      formula: 'dots',
      barWeight: 20,
      collarWeight: 2.5,
      useCollars: true,
      showBodyweightOnPublic: false,
      showWeightClassesOnPublic: false,
      plates: structuredClone(DEFAULT_PLATES)
    },
    cloud: {
      enabled: false,
      databaseUrl: '',
      roomCode: 'meet-' + Math.random().toString(36).slice(2, 8),
      secretToken: ''
    },
    referees: {
      left: emptyRefVote(),
      chief: emptyRefVote(),
      right: emptyRefVote(),
      lastRevealedResult: null
    },
    nextAttemptQueue: [],
    lifters
  };
}

function emptyRefVote() {
  return { decision: null, reason: null, attemptKey: null, timestamp: 0 };
}

class Store {
  constructor() {
    this.listeners = new Set();
    this.revealTimeoutId = null;
    this.sync = new RealtimeSync((incoming, source) => this.handleRemoteState(incoming, source), () => this.notify());

    const loaded = this.sync.loadLocalMulti();
    if (loaded && loaded.meets && Object.keys(loaded.meets).length > 0) {
      this.multi = loaded;
      for (const id of Object.keys(this.multi.meets)) {
        this.multi.meets[id] = this.mergeMeetDefaults(this.multi.meets[id]);
      }
      if (!this.multi.meets[this.multi.activeMeetId]) {
        this.multi.activeMeetId = Object.keys(this.multi.meets)[0];
      }
    } else {
      const initialMeet = createMeetState({ meetName: 'Mit Styrkeløftstævne', includeSampleLifters: false });
      this.multi = {
        activeMeetId: initialMeet.id,
        meets: { [initialMeet.id]: initialMeet }
      };
    }

    this.applyUrlParams();

    if (this.state.cloud.enabled && this.state.cloud.databaseUrl) {
      this.sync.connectFirebase(this.state.cloud);
    }
    this.scheduleRevealExpiryCheck();
  }

  get state() {
    return this.multi.meets[this.multi.activeMeetId];
  }

  mergeMeetDefaults(saved) {
    const base = createMeetState({ id: saved.id, includeSampleLifters: false });
    return {
      ...base,
      ...saved,
      projectorMode: ['schedule', 'results'].includes(saved.projectorMode) ? saved.projectorMode : 'competition',
      resultsConfig: { groupBy: 'overall', sortBy: 'selected', sexFilter: 'ALL', showAllAttempts: false, showPodium: true, useForecast: false, ...(saved.resultsConfig || {}) },
      schedule: Array.isArray(saved.schedule) && saved.schedule.length > 0 ? saved.schedule : base.schedule,
      _v14WcDefaultOff: true,
      settings: {
        ...base.settings,
        ...(saved.settings || {}),
        // Sikrer at vægtklassevisning som standard er slået fra (ligesom kropsvægt), også på eksisterende stævner første gang v14 indlæses
        showWeightClassesOnPublic: saved._v14WcDefaultOff ? Boolean(saved.settings?.showWeightClassesOnPublic) : false,
        theme: saved.settings?.theme === 'light' ? 'light' : 'dark',
        plates: saved.settings?.plates ? saved.settings.plates : structuredClone(DEFAULT_PLATES)
      },
      cloud: { ...base.cloud, ...(saved.cloud || {}) },
      referees: {
        left: saved.referees?.left || emptyRefVote(),
        chief: saved.referees?.chief || emptyRefVote(),
        right: saved.referees?.right || emptyRefVote(),
        lastRevealedResult: saved.referees?.lastRevealedResult || null
      },
      lifters: Array.isArray(saved.lifters) ? saved.lifters : []
    };
  }

  applyUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const meetParam = params.get('meet');
    if (meetParam && this.multi.meets[meetParam]) {
      this.multi.activeMeetId = meetParam;
    }

    const db = params.get('db');
    const room = params.get('room');
    const token = params.get('token');
    if (db && room) {
      let targetMeet = Object.values(this.multi.meets).find(m => m.cloud?.roomCode === room);
      if (!targetMeet) {
        targetMeet = createMeetState({ id: `cloud_${room}`, meetName: `Live Stævne (${room})`, includeSampleLifters: false });
        this.multi.meets[targetMeet.id] = targetMeet;
      }
      targetMeet.cloud = {
        enabled: true,
        databaseUrl: db,
        roomCode: room,
        secretToken: token || ''
      };
      this.multi.activeMeetId = targetMeet.id;
    }
  }

  preserveActiveReveal(incomingMeet) {
    const currentRev = this.state?.referees?.lastRevealedResult;
    const incomingRev = incomingMeet?.referees?.lastRevealedResult;
    if (
      currentRev &&
      currentRev.expiresAt > Date.now() &&
      !incomingRev &&
      !incomingMeet?.barLoaded &&
      Number(incomingMeet?.currentGroup) === Number(currentRev.group) &&
      incomingMeet?.currentDiscipline === currentRev.discipline
    ) {
      incomingMeet.referees.lastRevealedResult = currentRev;
    }
  }

  scheduleRevealExpiryCheck() {
    if (this.revealTimeoutId) {
      clearTimeout(this.revealTimeoutId);
      this.revealTimeoutId = null;
    }
    const rev = this.state?.referees?.lastRevealedResult;
    if (rev && rev.expiresAt) {
      const remaining = rev.expiresAt - Date.now();
      if (remaining <= 0) {
        this.state.referees.lastRevealedResult = null;
        this.notify();
      } else {
        this.revealTimeoutId = setTimeout(() => {
          if (this.state?.referees?.lastRevealedResult?.revealedAt === rev.revealedAt) {
            this.state.referees.lastRevealedResult = null;
            this.sync.saveAndBroadcast(this.multi, this.state, false);
            this.notify();
          }
        }, remaining + 40);
      }
    }
  }

  getActiveRevealedResult() {
    const rev = this.state?.referees?.lastRevealedResult;
    if (!rev) return null;
    if (Number(rev.group) !== Number(this.state.currentGroup)) return null;
    if (rev.discipline !== this.state.currentDiscipline) return null;
    if (rev.expiresAt && Date.now() >= rev.expiresAt) return null;
    return rev;
  }

  getMeetsList() {
    return Object.values(this.multi.meets)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map(m => ({
        id: m.id,
        meetName: m.meetName,
        lifterCount: m.lifters?.length || 0,
        currentGroup: m.currentGroup,
        currentDiscipline: m.currentDiscipline,
        theme: m.settings?.theme || 'dark',
        isActive: m.id === this.multi.activeMeetId
      }));
  }

  switchMeet(meetId) {
    if (!this.multi.meets[meetId]) return;
    this.multi.activeMeetId = meetId;
    this.sync.connectFirebase(this.state.cloud);
    this.sync.saveAndBroadcast(this.multi, this.state, false);
    this.scheduleRevealExpiryCheck();
    this.notify();
  }

  createNewMeet({ meetName, copySettings = true, withSampleData = false }) {
    const baseSettings = copySettings ? this.state.settings : null;
    const newMeet = createMeetState({
      meetName: meetName || 'Nyt Stævne',
      baseSettings,
      includeSampleLifters: withSampleData
    });
    if (copySettings && this.state.cloud?.databaseUrl) {
      newMeet.cloud.databaseUrl = this.state.cloud.databaseUrl;
      newMeet.cloud.secretToken = this.state.cloud.secretToken;
    }
    this.multi.meets[newMeet.id] = newMeet;
    this.switchMeet(newMeet.id);
    return newMeet;
  }

  deleteMeet(meetId) {
    const keys = Object.keys(this.multi.meets);
    if (keys.length <= 1) return false;
    delete this.multi.meets[meetId];
    if (this.multi.activeMeetId === meetId) {
      this.multi.activeMeetId = Object.keys(this.multi.meets)[0];
      this.sync.connectFirebase(this.state.cloud);
    }
    this.sync.saveAndBroadcast(this.multi, this.state, false);
    this.notify();
    return true;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) fn(this.state);
  }

  handleRemoteState(incoming, source) {
    if (source === 'broadcast-judge') {
      const { meetId, position, signalObj } = incoming;
      const target = this.multi.meets[meetId] || this.state;
      if (target && ['left', 'chief', 'right'].includes(position)) {
        target.referees[position] = signalObj || emptyRefVote();
        if (target.id === this.multi.activeMeetId) {
          this.checkAutoRefereeCompletion();
          this.scheduleRevealExpiryCheck();
          this.notify();
        }
      }
      return;
    }

    if (source === 'broadcast' || source === 'storage') {
      if (incoming && incoming.meets) {
        const activeId = this.multi.activeMeetId;
        if (incoming.meets[activeId]) {
          const mergedActive = this.mergeMeetDefaults(incoming.meets[activeId]);
          this.preserveActiveReveal(mergedActive);
          incoming.meets[activeId] = mergedActive;
        }
        this.multi = incoming;
        for (const id of Object.keys(this.multi.meets)) {
          this.multi.meets[id] = this.mergeMeetDefaults(this.multi.meets[id]);
        }
        this.scheduleRevealExpiryCheck();
        this.notify();
      }
      return;
    }

    if (source === 'firebase-partial') {
      const { partialPath, partialData } = incoming;
      if (partialPath === '/referees' && partialData) {
        this.state.referees = {
          left: partialData.left || emptyRefVote(),
          chief: partialData.chief || emptyRefVote(),
          right: partialData.right || emptyRefVote(),
          lastRevealedResult: partialData.lastRevealedResult || this.state.referees.lastRevealedResult || null
        };
        const completed = this.checkAutoRefereeCompletion();
        if (completed) {
          this.sync.saveAndBroadcast(this.multi, this.state, true);
        }
        this.scheduleRevealExpiryCheck();
        this.notify();
        return;
      }

      if (partialPath.startsWith('/referees/')) {
        const subKey = partialPath.replace('/referees/', '').split('/')[0];
        if (subKey === 'lastRevealedResult') {
          if (partialData) {
            this.state.referees.lastRevealedResult = partialData;
            this.scheduleRevealExpiryCheck();
            this.notify();
          }
          return;
        }
        if (['left', 'chief', 'right'].includes(subKey)) {
          if (!partialData && this.getActiveRevealedResult()) {
            return;
          }
          this.state.referees[subKey] = partialData || emptyRefVote();
          const completed = this.checkAutoRefereeCompletion();
          this.sync.saveAndBroadcast(this.multi, this.state, completed);
          this.scheduleRevealExpiryCheck();
          this.notify();
        }
      }
    } else if (source === 'firebase-full' && incoming && incoming.lifters) {
      const merged = this.mergeMeetDefaults({ ...incoming, id: this.multi.activeMeetId });
      this.preserveActiveReveal(merged);
      this.multi.meets[this.multi.activeMeetId] = merged;
      localStorage.setItem('vih_powerlifting_multi_v3', JSON.stringify(this.multi));
      this.scheduleRevealExpiryCheck();
      this.notify();
    }
  }

  update(mutator, pushCloud = true, debounceCloudMs = 0) {
    const prevGroup = this.state.currentGroup;
    const prevDisc = this.state.currentDiscipline;

    mutator(this.state);

    if (this.state.currentGroup !== prevGroup || this.state.currentDiscipline !== prevDisc) {
      this.state.barLoaded = false;
      this.state.liftTimerEnd = null;
      this.state.referees.left = emptyRefVote();
      this.state.referees.chief = emptyRefVote();
      this.state.referees.right = emptyRefVote();
      this.state.referees.lastRevealedResult = null;

      // Hvis man skifter aktiv løftegruppe/disciplin på Styrepulten, følger activeScheduleId automatisk med,
      // så tidligere programpunkter automatisk betragtes som overståede på projektoren!
      const matchingSch = (this.state.schedule || []).find(
        it => it.type === 'lift' &&
        it.discipline === this.state.currentDiscipline &&
        Array.isArray(it.groups) &&
        it.groups.map(Number).includes(Number(this.state.currentGroup))
      );
      if (matchingSch) {
        this.state.activeScheduleId = matchingSch.id;
      }
    }

    this.sync.saveAndBroadcast(this.multi, this.state, pushCloud, debounceCloudMs);
    this.scheduleRevealExpiryCheck();
    this.notify();
  }

  updateRealtime(mutator) {
    this.update(mutator, true, 350);
  }

  // --- Projektor-tilstand, Program & Runde-nedtælling ---
  setProjectorMode(mode) {
    const allowed = ['schedule', 'competition', 'results'];
    this.update(s => {
      s.projectorMode = allowed.includes(mode) ? mode : 'competition';
    });
  }

  toggleProjectorMode() {
    const order = ['schedule', 'competition', 'results'];
    const idx = order.indexOf(this.state.projectorMode);
    this.setProjectorMode(order[(idx + 1) % order.length]);
  }

  startRoundCountdownMinutes(mins) {
    const ms = Math.max(1, Number(mins) || 5) * 60000;
    const target = Date.now() + ms;
    const dt = new Date(target);
    const label = `Kl. ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    this.update(s => {
      s.roundCountdownEnd = target;
      s.roundCountdownLabel = label;
    });
  }

  startRoundCountdownToClock(hhmm) {
    const match = String(hhmm || '').trim().match(/^(\d{1,2})[:.](\d{2})$/);
    if (!match) return false;
    const hh = parseInt(match[1], 10);
    const mm = parseInt(match[2], 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return false;

    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
    if (target.getTime() <= Date.now()) {
      // Hvis klokkeslættet er passeret i dag, tolkes som få minutter eller næste døgn
      return false;
    }
    this.update(s => {
      s.roundCountdownEnd = target.getTime();
      s.roundCountdownLabel = `Kl. ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    });
    return true;
  }

  clearRoundCountdown() {
    this.update(s => {
      s.roundCountdownEnd = null;
      s.roundCountdownLabel = '';
    });
  }

  activateScheduleItem(itemId) {
    this.update(s => {
      const item = (s.schedule || []).find(x => x.id === itemId);
      if (!item) return;
      s.activeScheduleId = item.id;

      if (item.type === 'lift') {
        if (item.discipline) s.currentDiscipline = item.discipline;
        if (item.groups && item.groups.length > 0) {
          s.currentGroup = Number(item.groups[0]);
        }
        s.projectorMode = 'competition';

        // Hvis programpunktets klokkeslæt ligger ude i fremtiden i dag, sæt automatisk nedtællingen til det klokkeslæt!
        const match = String(item.time || '').trim().match(/^(\d{1,2})[:.](\d{2})$/);
        if (match) {
          const hh = parseInt(match[1], 10);
          const mm = parseInt(match[2], 10);
          const now = new Date();
          const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
          if (target.getTime() > Date.now()) {
            s.roundCountdownEnd = target.getTime();
            s.roundCountdownLabel = `Kl. ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
          }
        }
      } else if (item.type === 'weighin') {
        s.activeWeighInId = item.id;
        s.projectorMode = 'schedule';
      } else {
        s.projectorMode = 'schedule';
      }
    });
  }

  toggleScheduleItemDone(itemId) {
    this.update(s => {
      const item = (s.schedule || []).find(x => x.id === itemId);
      if (!item) return;
      item.done = !item.done;
    });
  }

  /**
   * Afgør om et programpunkt er overstået (så det ikke længere skal vises på projektoren):
   * 1. Manuelt markeret færdigt (item.done === true)
   * 2. Ligger FØR det nuværende aktive programpunkt / den aktive løftegruppe i programlisten
   * 3. Er en løftegruppe hvor samtlige løft i gruppen allerede er gennemført
   * 4. Har et klokkeslæt der er passeret (når næste punkts klokkeslæt er nået, eller >30 min efter sidste punkt) — og ikke er aktivt lige nu
   */
  isScheduleItemPast(item, idx, scheduleList = this.state.schedule || []) {
    if (!item) return false;
    if (item.done) return true;

    const s = this.state;
    const activeIdx = this.getEffectiveActiveScheduleIndex(scheduleList);

    // Hvis dette punkt selv er det aktive punkt lige nu, er det IKKE forbi
    if (idx === activeIdx) return false;

    // Alle punkter der ligger før det aktuelt igangværende punkt i dagens program er overstået!
    if (activeIdx > -1 && idx < activeIdx) {
      return true;
    }

    // Hvis det er en løftegruppe, og gruppen har løftere men 0 ventende løft tilbage (og mindst ét afgjort/skippet løft), er den færdig
    if (item.type === 'lift' && item.discipline && Array.isArray(item.groups) && item.groups.length > 0) {
      const grpNums = item.groups.map(Number);
      const grpLifters = s.lifters.filter(l => grpNums.includes(Number(l.group)) && l.active !== false);
      if (grpLifters.length > 0) {
        let anyPending = false;
        let anyResolved = false;
        for (const l of grpLifters) {
          const { weights, statuses } = getDisciplineData(l, item.discipline);
          for (let r = 0; r < 3; r++) {
            if (statuses[r] === 'pending' && Number(weights[r]) > 0) anyPending = true;
            if (statuses[r] === 'good' || statuses[r] === 'bad') anyResolved = true;
          }
        }
        if (!anyPending && anyResolved) return true;
      }
    }

    // Tidstjek hvis intet senere punkt er startet manuelt endnu:
    // Et punkt er forbi efter klokken, når det efterfølgende punkts starttidspunkt er nået!
    const parseMins = (tStr) => {
      const m = String(tStr || '').trim().match(/^(\d{1,2})[:.](\d{2})$/);
      if (!m) return null;
      return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    };

    // Tjek kun klokkeslæt hvis stævnets tider ser ud til at køre nu (dvs. mindst ét punkt er nået, men ikke hvis alle tider er fra i morges under en aftentest)
    if (activeIdx === -1) {
      const now = new Date();
      const nowMins = now.getHours() * 60 + now.getMinutes();
      const thisMins = parseMins(item.time);
      const nextItem = scheduleList[idx + 1];
      const nextMins = nextItem ? parseMins(nextItem.time) : (thisMins !== null ? thisMins + 45 : null);

      // Sikkerhed mod tom skærm ved forberedelse om aftenen: skjul kun via klokken hvis der stadig er senere punkter i dag der IKKE er passeret!
      const lastItemMins = scheduleList.length > 0 ? parseMins(scheduleList[scheduleList.length - 1].time) : null;
      const withinMeetDayWindow = lastItemMins !== null && nowMins <= (lastItemMins + 60);

      if (withinMeetDayWindow && nextMins !== null && nowMins >= nextMins) {
        return true;
      }
    }

    return false;
  }

  getEffectiveActiveScheduleIndex(scheduleList = this.state.schedule || []) {
    const s = this.state;
    if (s.activeScheduleId) {
      const explicitIdx = scheduleList.findIndex(x => x.id === s.activeScheduleId && !x.done);
      if (explicitIdx !== -1) return explicitIdx;
    }
    // Ellers match mod aktuel disciplin + gruppe hvis der allerede er løftet mindst ét løft i stævnet eller barLoaded er sat
    const hasMeetStarted = s.barLoaded || s.lifters.some(l =>
      ['sqStatus', 'bpStatus', 'dlStatus'].some(k => l[k]?.some(st => st === 'good' || st === 'bad'))
    );
    if (hasMeetStarted) {
      const autoIdx = scheduleList.findIndex(
        it => !it.done &&
        it.type === 'lift' &&
        it.discipline === s.currentDiscipline &&
        Array.isArray(it.groups) &&
        it.groups.map(Number).includes(Number(s.currentGroup))
      );
      if (autoIdx !== -1) return autoIdx;
    }
    return -1;
  }

  getScheduledTimeForGroup(group, discipline) {
    const items = this.state.schedule || [];
    const found = items.find(
      it => it.type === 'lift' &&
      it.discipline === discipline &&
      Array.isArray(it.groups) &&
      it.groups.map(Number).includes(Number(group))
    );
    return found ? found.time : null;
  }

  // --- Weigh-in & Løfter-selvbetjening (kropsvægt + startvægte + næste forsøg under stævnet) ---
  confirmWeighInAndAttempts(lifterId, payload) {
    this.update(s => {
      const l = s.lifters.find(x => x.id === lifterId);
      if (!l) return;

      if (payload.bw !== undefined) l.bw = Math.max(0, Number(payload.bw) || 0);
      if (payload.rackSQ !== undefined) l.rackSQ = String(payload.rackSQ).trim();
      if (payload.rackBP !== undefined) l.rackBP = String(payload.rackBP).trim();
      if (payload.weighedIn !== undefined) l.weighedIn = Boolean(payload.weighedIn);

      // Opdatér ethvert pending forsøg som løfteren har tastet ind (både 1. forsøg ved weigh-in og 2./3. forsøg under stævnet)
      for (const [discKey, arrKey, stKey] of [['SQ', 'sq', 'sqStatus'], ['BP', 'bp', 'bpStatus'], ['DL', 'dl', 'dlStatus']]) {
        const updates = payload[discKey];
        if (Array.isArray(updates)) {
          for (let r = 0; r < 3; r++) {
            if (updates[r] !== undefined && updates[r] !== null && (l[stKey][r] === 'pending' || (r === 0 && l[stKey][0] === 'skip'))) {
              const w = Math.max(0, Number(updates[r]) || 0);
              l[arrKey][r] = w;
              if (r === 0) {
                l[stKey][0] = w > 0 ? 'pending' : 'skip';
              }
              // Marker evt. 60s kø som bekræftet hvis løfteren tastede sit næste forsøg herfra
              const qItem = s.nextAttemptQueue.find(i => i.lifterId === l.id && i.discipline === discKey && i.nextRound === r);
              if (qItem && w > 0) {
                qItem.selectedWeight = w;
                qItem.confirmed = true;
              }
            }
          }
        }
      }
    });
  }

  getCurrentQueue() {
    return getQueueForGroup(this.state.lifters, this.state.currentGroup, this.state.currentDiscipline);
  }

  getCurrentAttempt() {
    const q = this.getCurrentQueue();
    return q.length > 0 ? q[0] : null;
  }

  getAttemptKey(attempt) {
    if (!attempt) return null;
    return `${attempt.lifterId}:${attempt.discipline}:${attempt.round}`;
  }

  submitRefereeSignal(position, decision, reason = null) {
    const active = this.getCurrentAttempt();
    if (!active) return false;

    const currentKey = this.getAttemptKey(active);
    const existing = this.state.referees[position];

    if (existing?.decision && existing?.attemptKey === currentKey) {
      return false;
    }

    const signal = {
      decision,
      reason,
      attemptKey: currentKey,
      timestamp: Date.now()
    };
    this.state.referees[position] = signal;

    const completedAllThree = this.checkAutoRefereeCompletion();

    if (completedAllThree) {
      this.sync.saveAndBroadcast(this.multi, this.state, true);
    } else {
      localStorage.setItem('vih_powerlifting_multi_v3', JSON.stringify(this.multi));
      this.sync.broadcastJudgeSignalLocal(this.state.id, position, signal);
      this.sync.sendJudgeSignal(this.state.cloud, position, signal);
    }

    this.scheduleRevealExpiryCheck();
    this.notify();
    return true;
  }

  checkAutoRefereeCompletion() {
    const active = this.getCurrentAttempt();
    const currentKey = this.getAttemptKey(active);
    const { left, chief, right } = this.state.referees;

    if (
      left?.decision && chief?.decision && right?.decision &&
      (!currentKey || (left.attemptKey === currentKey && chief.attemptKey === currentKey && right.attemptKey === currentKey))
    ) {
      const whiteCount = [left.decision, chief.decision, right.decision].filter(d => d === 'good').length;
      const overallGood = whiteCount >= 2;
      const now = Date.now();

      this.state.referees.lastRevealedResult = {
        attemptKey: currentKey,
        lifterId: active ? active.lifterId : '',
        lifterName: active ? active.lifter.name : '',
        weight: active ? active.weight : 0,
        attemptNumber: active ? active.attemptNumber : 1,
        group: this.state.currentGroup,
        discipline: this.state.currentDiscipline,
        overall: overallGood ? 'good' : 'bad',
        lights: {
          left: { ...left },
          chief: { ...chief },
          right: { ...right }
        },
        revealedAt: now,
        expiresAt: now + REVEAL_HOLD_MS
      };

      if (active) {
        this._recordLiftOutcome(active, overallGood ? 'good' : 'bad');
      }

      this.state.referees.left = emptyRefVote();
      this.state.referees.chief = emptyRefVote();
      this.state.referees.right = emptyRefVote();
      return true;
    }
    return false;
  }

  judgeCurrentLiftManually(outcome) {
    const active = this.getCurrentAttempt();
    if (!active) return;

    const currentKey = this.getAttemptKey(active);
    const now = Date.now();
    const fakeLight = { decision: outcome, reason: outcome === 'bad' ? 'red' : null, attemptKey: currentKey, timestamp: now };

    this.update((s) => {
      s.referees.lastRevealedResult = {
        attemptKey: currentKey,
        lifterId: active.lifterId,
        lifterName: active.lifter.name,
        weight: active.weight,
        attemptNumber: active.attemptNumber,
        group: s.currentGroup,
        discipline: s.currentDiscipline,
        overall: outcome,
        lights: { left: fakeLight, chief: fakeLight, right: fakeLight },
        revealedAt: now,
        expiresAt: now + REVEAL_HOLD_MS
      };
      this._recordLiftOutcome(active, outcome);
      s.referees.left = emptyRefVote();
      s.referees.chief = emptyRefVote();
      s.referees.right = emptyRefVote();
    });
  }

  _recordLiftOutcome(activeAttempt, outcome) {
    const lifter = this.state.lifters.find(l => l.id === activeAttempt.lifterId);
    if (!lifter) return;

    const { weights, statuses } = getDisciplineData(lifter, activeAttempt.discipline);
    const r = activeAttempt.round;
    statuses[r] = outcome;
    if (lifter.reliftAtEnd) {
      delete lifter.reliftAtEnd[`${activeAttempt.discipline}${r}`];
    }

    this.state.barLoaded = false;
    this.state.liftTimerEnd = null;
    this.state.roundCountdownEnd = null;

    if (r < 2) {
      const currentW = Number(weights[r]) || 25;
      const minNext = outcome === 'good' ? currentW + 2.5 : currentW;

      // Skriv IKKE automatisk vægten ind i selve forsøget — lad den stå tom (0) så løfteren selv vælger (eller indtil 60s uret udløber)
      if (weights[r + 1] > 0 && weights[r + 1] < minNext) {
        weights[r + 1] = 0;
      }
      statuses[r + 1] = 'pending';

      this.state.nextAttemptQueue = this.state.nextAttemptQueue.filter(item => item.lifterId !== lifter.id);
      this.state.nextAttemptQueue.push({
        lifterId: lifter.id,
        lifterName: lifter.name,
        lot: lifter.lot,
        discipline: activeAttempt.discipline,
        nextRound: r + 1,
        lastWeight: currentW,
        lastOutcome: outcome,
        minNextWeight: minNext,
        selectedWeight: weights[r + 1] > 0 ? weights[r + 1] : null,
        confirmed: weights[r + 1] >= minNext,
        autoAssigned: false,
        expiresAt: Date.now() + 60000
      });
    }
  }

  applyLiftQuickAction(lifterId, discipline, roundIdx, newWeight, action) {
    this.update((s) => {
      const lifter = s.lifters.find(l => l.id === lifterId);
      if (!lifter) return;
      const { weights, statuses } = getDisciplineData(lifter, discipline);
      if (!lifter.reliftAtEnd) lifter.reliftAtEnd = {};
      const reliftKey = `${discipline}${roundIdx}`;

      const cleanW = Math.max(0, Number(newWeight) || 0);
      if (cleanW > 0 || action === 'skip' || action === 'skip-rest') {
        weights[roundIdx] = cleanW;
      }

      if (action === 'weight-only') return;

      if (action === 'good' || action === 'bad') {
        statuses[roundIdx] = action;
        delete lifter.reliftAtEnd[reliftKey];
        if (roundIdx < 2) {
          const minNext = action === 'good' ? cleanW + 2.5 : cleanW;
          if (weights[roundIdx + 1] > 0 && weights[roundIdx + 1] < minNext) {
            weights[roundIdx + 1] = 0;
          }
          if (statuses[roundIdx + 1] !== 'good' && statuses[roundIdx + 1] !== 'bad' && statuses[roundIdx + 1] !== 'skip') {
            statuses[roundIdx + 1] = 'pending';
          }
          if (!weights[roundIdx + 1] || weights[roundIdx + 1] <= 0) {
            s.nextAttemptQueue = s.nextAttemptQueue.filter(i => i.lifterId !== lifterId);
            s.nextAttemptQueue.push({
              lifterId: lifter.id,
              lifterName: lifter.name,
              lot: lifter.lot,
              discipline,
              nextRound: roundIdx + 1,
              lastWeight: cleanW || 25,
              lastOutcome: action,
              minNextWeight: minNext,
              selectedWeight: null,
              confirmed: false,
              autoAssigned: false,
              expiresAt: Date.now() + 60000
            });
          }
        }
      } else if (action === 'skip') {
        statuses[roundIdx] = 'skip';
        delete lifter.reliftAtEnd[reliftKey];
        if (roundIdx < 2 && (!weights[roundIdx + 1] || weights[roundIdx + 1] <= 0) && cleanW > 0) {
          weights[roundIdx + 1] = cleanW;
          statuses[roundIdx + 1] = 'pending';
        }
        s.nextAttemptQueue = s.nextAttemptQueue.filter(i => !(i.lifterId === lifterId && i.nextRound === roundIdx));
      } else if (action === 'skip-rest') {
        for (let r = roundIdx; r < 3; r++) {
          statuses[r] = 'skip';
          delete lifter.reliftAtEnd[`${discipline}${r}`];
        }
        s.nextAttemptQueue = s.nextAttemptQueue.filter(i => i.lifterId !== lifterId);
      } else if (action === 'relift-now' || action === 'relift-end') {
        if (weights[roundIdx] <= 0) weights[roundIdx] = 25;
        statuses[roundIdx] = 'pending';
        if (action === 'relift-end') {
          lifter.reliftAtEnd[reliftKey] = Date.now();
        } else {
          delete lifter.reliftAtEnd[reliftKey];
        }
        if (roundIdx < 2 && statuses[roundIdx + 1] === 'pending') {
          const nextQ = s.nextAttemptQueue.find(i => i.lifterId === lifterId && i.nextRound === roundIdx + 1);
          if (nextQ && !nextQ.confirmed) {
            weights[roundIdx + 1] = 0;
          }
          s.nextAttemptQueue = s.nextAttemptQueue.filter(i => !(i.lifterId === lifterId && i.nextRound === roundIdx + 1));
        }
        s.barLoaded = false;
        s.liftTimerEnd = null;
        s.referees.lastRevealedResult = null;
      }
    });
  }

  setNextAttemptWeight(lifterId, discipline, roundIdx, newWeight, { countAsDL3Change = false, adminOverride = false } = {}) {
    let errorMsg = null;
    this.update((s) => {
      const lifter = s.lifters.find(l => l.id === lifterId);
      if (!lifter) return;

      if (discipline === 'DL' && roundIdx === 2 && countAsDL3Change && !adminOverride) {
        const groupLifters = s.lifters.filter(l => Number(l.group) === Number(lifter.group));
        const active = this.getCurrentAttempt();
        const rules = getDL3ChangeConstraints(lifter, groupLifters, active, s.barLoaded);

        if (rules.used >= 2) {
          errorMsg = `${lifter.name} har allerede brugt begge sine 2 tilladte ændringer på 3. dødløft.`;
          return;
        }
        if (rules.isLockedOnPlatform) {
          errorMsg = `Stangen er allerede meldt klar til ${lifter.name} — ændring ikke længere tilladt.`;
          return;
        }
        if (Number(newWeight) < rules.minAllowed) {
          errorMsg = `Vægten kan ikke sættes lavere end ${rules.minAllowed.toFixed(1)} kg (minimum pga. 2. forsøg eller stangens nuværende vægt i runde 3).`;
          return;
        }
        if (Number(newWeight) !== Number(lifter.dl[2])) {
          lifter.dl3ChangesUsed = rules.used + 1;
        }
      }

      const { weights, statuses } = getDisciplineData(lifter, discipline);
      weights[roundIdx] = Number(newWeight);
      statuses[roundIdx] = 'pending';

      const qItem = s.nextAttemptQueue.find(i => i.lifterId === lifterId && i.nextRound === roundIdx);
      if (qItem) {
        qItem.selectedWeight = Number(newWeight);
        qItem.confirmed = true;
        qItem.autoAssigned = false;
      }
    });
    return errorMsg;
  }

  setBarLoaded() {
    this.update((s) => {
      s.barLoaded = true;
      s.liftTimerEnd = Date.now() + 60000;
      s.roundCountdownEnd = null; // Runde-nedtælling ryddes automatisk så snart første stang meldes klar!
      s.referees.lastRevealedResult = null;
    });
  }

  resetCurrentLiftTimer() {
    this.update((s) => {
      s.barLoaded = false;
      s.liftTimerEnd = null;
      s.referees.left = emptyRefVote();
      s.referees.chief = emptyRefVote();
      s.referees.right = emptyRefVote();
      s.referees.lastRevealedResult = null;
    });
  }

  /**
   * Når 60-sekunders fristen på Næste Vægt udløber uden at løfteren har valgt vægt,
   * tildeles IPF's minimums-næstevægt (+2,5 kg ved godkendt / samme ved underkendt), så runden kan køre videre.
   */
  processExpiredNextAttemptTimers() {
    const now = Date.now();
    const expiredItems = (this.state.nextAttemptQueue || []).filter(
      item => !item.confirmed && !item.autoAssigned && item.expiresAt && now >= item.expiresAt
    );
    if (expiredItems.length === 0) return false;

    this.update(s => {
      for (const exp of expiredItems) {
        const qItem = s.nextAttemptQueue.find(i => i.lifterId === exp.lifterId && i.nextRound === exp.nextRound && i.discipline === exp.discipline);
        const lifter = s.lifters.find(l => l.id === exp.lifterId);
        if (!lifter || !qItem) continue;
        const { weights, statuses } = getDisciplineData(lifter, exp.discipline);
        const fallbackW = exp.minNextWeight || (exp.lastOutcome === 'good' ? (Number(exp.lastWeight) || 25) + 2.5 : (Number(exp.lastWeight) || 25));
        if (statuses[exp.nextRound] === 'pending' && (!weights[exp.nextRound] || weights[exp.nextRound] <= 0)) {
          weights[exp.nextRound] = fallbackW;
        }
        qItem.selectedWeight = weights[exp.nextRound];
        qItem.autoAssigned = true;
      }
    });
    return true;
  }

  getUnchosenAttemptsForGroup(group = this.state.currentGroup, discipline = this.state.currentDiscipline) {
    const list = [];
    const groupLifters = this.state.lifters.filter(l => Number(l.group) === Number(group) && l.active !== false);
    for (const l of groupLifters) {
      const { weights, statuses } = getDisciplineData(l, discipline);
      for (let r = 1; r < 3; r++) {
        if (
          statuses[r] === 'pending' &&
          (!weights[r] || Number(weights[r]) <= 0) &&
          (statuses[r - 1] === 'good' || statuses[r - 1] === 'bad')
        ) {
          const prevW = Number(weights[r - 1]) || 25;
          const minNext = statuses[r - 1] === 'good' ? prevW + 2.5 : prevW;
          list.push({ lifter: l, round: r, attemptNumber: r + 1, minNext });
          break;
        }
      }
    }
    return list;
  }

  assignDefaultWeightsForUnchosen(group = this.state.currentGroup, discipline = this.state.currentDiscipline) {
    const missing = this.getUnchosenAttemptsForGroup(group, discipline);
    if (missing.length === 0) return;
    this.update(s => {
      for (const m of missing) {
        const target = s.lifters.find(x => x.id === m.lifter.id);
        if (!target) continue;
        const { weights } = getDisciplineData(target, discipline);
        weights[m.round] = m.minNext;
        const qItem = s.nextAttemptQueue.find(i => i.lifterId === target.id && i.discipline === discipline && i.nextRound === m.round);
        if (qItem) {
          qItem.selectedWeight = m.minNext;
          qItem.autoAssigned = true;
        }
      }
    });
  }

  getGroups() {
    if (this.state.lifters && this.state.lifters.length > 0) {
      const set = new Set(this.state.lifters.map(l => Number(l.group) || 1));
      return Array.from(set).sort((a, b) => a - b);
    }
    return [1, 2, 3, 4];
  }
}

export const store = new Store();
