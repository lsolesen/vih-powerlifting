import { DEFAULT_PLATES } from './logic/plates.js';
import { parseVIHSpreadsheet, SAMPLE_VIH_TSV } from './logic/importer.js';
import { getQueueForGroup, getDisciplineData, getDL3ChangeConstraints } from './logic/order.js';
import { RealtimeSync } from './sync.js';

export const REVEAL_HOLD_MS = 7000;

export function createMeetState({
  id,
  meetName = 'Nyt Styrkeløftstævne',
  baseSettings = null,
  includeSampleLifters = false
} = {}) {
  const meetId = id || 'meet_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
  return {
    id: meetId,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    meetName,
    currentGroup: 1,
    currentDiscipline: 'SQ',
    barLoaded: false,
    liftTimerEnd: null,
    settings: baseSettings ? structuredClone(baseSettings) : {
      theme: 'dark', // 'dark' | 'light' på stævneniveau
      formula: 'dots',
      barWeight: 20,
      collarWeight: 2.5,
      useCollars: true,
      showBodyweightOnPublic: false,
      showWeightClassesOnPublic: true,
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
    lifters: includeSampleLifters ? parseVIHSpreadsheet(SAMPLE_VIH_TSV) : []
  };
}

function emptyRefVote() {
  return { decision: null, reason: null, attemptKey: null, timestamp: 0 };
}

class Store {
  constructor() {
    this.listeners = new Set();
    this.revealTimeoutId = null;
    this.sync = new RealtimeSync((incoming, source) => this.handleRemoteState(incoming, source));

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
      settings: {
        ...base.settings,
        ...(saved.settings || {}),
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
        const incomingRefs = {
          left: partialData.left || emptyRefVote(),
          chief: partialData.chief || emptyRefVote(),
          right: partialData.right || emptyRefVote(),
          lastRevealedResult: partialData.lastRevealedResult || this.state.referees.lastRevealedResult || null
        };
        this.state.referees = incomingRefs;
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
    }

    this.sync.saveAndBroadcast(this.multi, this.state, pushCloud, debounceCloudMs);
    this.scheduleRevealExpiryCheck();
    this.notify();
  }

  /**
   * Bruges til realtime-gemning mens man taster i inputfelter (fx under Løftere):
   * Gemmer straks (0 ms) lokalt + til åbne projektorfaner, og debouncer Firebase med 350 ms.
   */
  updateRealtime(mutator) {
    this.update(mutator, true, 350);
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

    if (r < 2) {
      const currentW = Number(weights[r]) || 25;
      const autoNext = outcome === 'good' ? currentW + 2.5 : currentW;
      if (!weights[r + 1] || weights[r + 1] < autoNext) {
        weights[r + 1] = autoNext;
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
        selectedWeight: weights[r + 1],
        confirmed: false,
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
        if (roundIdx < 2 && (!weights[roundIdx + 1] || weights[roundIdx + 1] <= 0)) {
          weights[roundIdx + 1] = action === 'good' ? cleanW + 2.5 : cleanW;
          statuses[roundIdx + 1] = 'pending';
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
      }
    });
    return errorMsg;
  }

  setBarLoaded() {
    this.update((s) => {
      s.barLoaded = true;
      s.liftTimerEnd = Date.now() + 60000;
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

  getGroups() {
    const set = new Set(this.state.lifters.map(l => Number(l.group) || 1));
    for (let g = 1; g <= 4; g++) set.add(g);
    return Array.from(set).sort((a, b) => a - b);
  }
}

export const store = new Store();
