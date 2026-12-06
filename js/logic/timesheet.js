import { getDisciplineData } from './order.js';

export const DEFAULT_TIMESHEET_CONFIG = {
  secSQ: 60,
  secBP: 60,
  secDL: 60,
  groupBreakMin: 5,
  discBreakMin: 10,
  defaultBreakMin: 20
};

export function getTimesheetConfig(state) {
  return {
    ...DEFAULT_TIMESHEET_CONFIG,
    ...(state?.timesheetConfig || {})
  };
}

export function parseClockToMinutes(timeStr) {
  const m = String(timeStr || '').trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

export function formatMinutesToClock(totalMinutes) {
  if (totalMinutes === null || totalMinutes === undefined || Number.isNaN(totalMinutes)) return '—';
  const rounded = Math.round(totalMinutes);
  const wrapped = ((rounded % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function timestampToDayMinutes(ts) {
  if (!ts) return null;
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

/**
 * Tilkobler automatisk tidsmåling på store-instansen uden at røre js/store.js!
 * Måler første "Stang klar" pr. gruppe/disciplin samt nøjagtigt sluttidspunkt på hvert afgjort løft.
 */
export function attachTimesheetHooks(store) {
  if (!store || store._timesheetHooksAttached) return;
  store._timesheetHooksAttached = true;

  // Sørg for at getGroups() altid afspejler det reelle antal grupper blandt løfterne (fx 3, 4 eller 5 grupper)
  store.getGroups = function () {
    const lifters = this.state?.lifters || [];
    if (lifters.length > 0) {
      const set = new Set(lifters.map(l => Math.max(1, Number(l.group) || 1)));
      return Array.from(set).sort((a, b) => a - b);
    }
    return [1, 2, 3, 4];
  };

  const ensureGroupLog = (s, disc, groupNum) => {
    if (!s.timingLog) s.timingLog = {};
    const key = `${disc}:${Number(groupNum)}`;
    if (!s.timingLog[key]) {
      s.timingLog[key] = { firstBarLoadedAt: null, startedAt: null, lastLiftAt: null };
    }
    return s.timingLog[key];
  };

  // 1. Hook setBarLoaded -> registrér gruppens reelle start når første stang meldes klar
  const origSetBarLoaded = store.setBarLoaded.bind(store);
  store.setBarLoaded = function (...args) {
    const active = store.getCurrentAttempt();
    origSetBarLoaded(...args);
    if (active) {
      store.update(s => {
        const log = ensureGroupLog(s, active.discipline, s.currentGroup);
        const now = Date.now();
        if (!log.firstBarLoadedAt) log.firstBarLoadedAt = now;
        if (!log.startedAt) log.startedAt = now;
      }, false);
    }
  };

  // 2. Hook _recordLiftOutcome -> gem tidsstempel på løfteren + gruppens seneste løft (fanger BÅDE 3-dommer-iPads og manuel Good/No lift!)
  const origRecordOutcome = store._recordLiftOutcome.bind(store);
  store._recordLiftOutcome = function (activeAttempt, outcome) {
    origRecordOutcome(activeAttempt, outcome);
    if (!activeAttempt) return;
    const now = Date.now();
    const lifter = store.state.lifters.find(l => l.id === activeAttempt.lifterId);
    if (lifter) {
      if (!lifter.attemptTimestamps) lifter.attemptTimestamps = {};
      lifter.attemptTimestamps[`${activeAttempt.discipline}${activeAttempt.round}`] = now;
    }
    const log = ensureGroupLog(store.state, activeAttempt.discipline, lifter?.group || store.state.currentGroup);
    if (!log.startedAt) log.startedAt = now - 60000;
    log.lastLiftAt = now;
  };

  // 3. Hook applyLiftQuickAction -> opdatér tidsstempel ved quick-modal rettelser / om-løft
  const origQuickAction = store.applyLiftQuickAction.bind(store);
  store.applyLiftQuickAction = function (lifterId, discipline, roundIdx, newWeight, action) {
    origQuickAction(lifterId, discipline, roundIdx, newWeight, action);
    const lifter = store.state.lifters.find(l => l.id === lifterId);
    if (!lifter) return;
    if (!lifter.attemptTimestamps) lifter.attemptTimestamps = {};
    const key = `${discipline}${roundIdx}`;

    if (action === 'good' || action === 'bad') {
      const now = Date.now();
      lifter.attemptTimestamps[key] = now;
      const log = ensureGroupLog(store.state, discipline, lifter.group);
      if (!log.startedAt) log.startedAt = now - 60000;
      log.lastLiftAt = now;
    } else if (action === 'relift-now' || action === 'relift-end') {
      delete lifter.attemptTimestamps[key];
    }
  };
}

/**
 * Analyserer hele programlisten for:
 *  A) Forhåndstjek: Er der sat tid nok af mellem punkterne (inkl. 5 min gruppepause / 10 min disciplinpause)?
 *  B) Live-tracking: Faktisk start/slut, sekunder pr. løft, resterende løft, afvigelse i min (+/-) og Projected Start på næste grupper!
 */
export function computeTimesheetAnalysis(state) {
  const cfg = getTimesheetConfig(state);
  const schedule = state?.schedule || [];
  const lifters = (state?.lifters || []).filter(l => l.active !== false);
  const nowDayMins = timestampToDayMinutes(Date.now());

  const secPerLiftForDisc = (disc) => {
    if (disc === 'BP') return Math.max(15, Number(cfg.secBP) || 60);
    if (disc === 'DL') return Math.max(15, Number(cfg.secDL) || 60);
    return Math.max(15, Number(cfg.secSQ) || 60);
  };

  // Find næste ikke-pause punkt efter indeks i, så vi ved hvilken overgangspause der kræves efter gruppen
  const getNextTransitionBreakMin = (idx, currentItem) => {
    if (currentItem.type !== 'lift') return 0;
    const nextImmediate = schedule[idx + 1];
    // Hvis næste punkt i programmet allerede er en eksplicit pause/frokost, behøver vi ikke lægge ekstra skiftepause oveni
    if (!nextImmediate || nextImmediate.type !== 'lift') return 0;
    if (nextImmediate.discipline !== currentItem.discipline) {
      return Math.max(0, Number(cfg.discBreakMin) ?? 10);
    }
    return Math.max(0, Number(cfg.groupBreakMin) ?? 5);
  };

  const rows = [];
  let runningProjectedCursor = null;

  for (let idx = 0; idx < schedule.length; idx++) {
    const item = schedule[idx];
    const plannedStartMin = parseClockToMinutes(item.time);
    const nextItem = schedule[idx + 1] || null;
    const nextPlannedStartMin = nextItem ? parseClockToMinutes(nextItem.time) : null;

    if (item.type !== 'lift') {
      // Pause, Opsætning eller Weigh-in
      const allocatedWindow = (plannedStartMin !== null && nextPlannedStartMin !== null && nextPlannedStartMin >= plannedStartMin)
        ? (nextPlannedStartMin - plannedStartMin)
        : Number(cfg.defaultBreakMin) || 20;

      const plannedEndMin = plannedStartMin !== null ? plannedStartMin + allocatedWindow : null;

      let projStart = plannedStartMin;
      if (runningProjectedCursor !== null && projStart !== null) {
        projStart = Math.max(projStart, runningProjectedCursor);
      } else if (projStart === null) {
        projStart = runningProjectedCursor;
      }
      const projEnd = projStart !== null ? projStart + allocatedWindow : null;
      if (projEnd !== null) runningProjectedCursor = projEnd;

      rows.push({
        idx,
        item,
        isLift: false,
        plannedStartMin,
        plannedEndMin,
        projStartMin: projStart,
        projEndMin: projEnd,
        allocatedWindow,
        transitionBreakAfter: 0
      });
      continue;
    }

    // Løftegruppe (SQ / BP / DL)
    const disc = item.discipline || 'SQ';
    const grpNums = Array.isArray(item.groups) && item.groups.length > 0 ? item.groups.map(Number) : [1];
    const grpLifters = lifters.filter(l => grpNums.includes(Number(l.group)));
    const targetSecPerLift = secPerLiftForDisc(disc);

    let totalAttempts = 0;
    let completedLifts = 0;
    let remainingLifts = 0;
    const timestamps = [];

    for (const l of grpLifters) {
      const { weights, statuses } = getDisciplineData(l, disc);
      for (let r = 0; r < 3; r++) {
        const st = statuses[r];
        if (st === 'skip') continue;
        totalAttempts++;
        if (st === 'good' || st === 'bad') {
          completedLifts++;
          const ts = l.attemptTimestamps?.[`${disc}${r}`];
          if (ts) timestamps.push(ts);
        } else {
          remainingLifts++;
        }
      }
    }

    timestamps.sort((a, b) => a - b);

    // Log fra første Stang klar / afgjorte løft i gruppen
    const logEntry = state?.timingLog?.[`${disc}:${grpNums[0]}`] || null;
    const firstTs = logEntry?.firstBarLoadedAt || logEntry?.startedAt || (timestamps[0] ? timestamps[0] - targetSecPerLift * 1000 : null);
    const lastTs = timestamps.length > 0 ? timestamps[timestamps.length - 1] : (logEntry?.lastLiftAt || null);

    const plannedLiftDurationMin = (totalAttempts * targetSecPerLift) / 60;
    const plannedEndMin = plannedStartMin !== null ? plannedStartMin + plannedLiftDurationMin : null;
    const transitionBreakAfter = getNextTransitionBreakMin(idx, item);
    const neededSlotToNextMin = plannedLiftDurationMin + transitionBreakAfter;

    // Forhåndstjek af tidsplanen mod næste programpunkts starttid
    let scheduleGapWarning = null;
    let windowSlackMin = null;
    if (plannedStartMin !== null && nextPlannedStartMin !== null) {
      const availableMin = nextPlannedStartMin - plannedStartMin;
      windowSlackMin = Math.round(availableMin - neededSlotToNextMin);
      if (windowSlackMin < -1) {
        scheduleGapWarning = `Mangler ${Math.abs(windowSlackMin)} min før kl. ${nextItem.time}`;
      }
    }

    // Faktisk målt tempo (sekunder pr. løft)
    let actualSecPerLift = null;
    if (completedLifts >= 2 && timestamps.length >= 2) {
      const spanSec = (timestamps[timestamps.length - 1] - timestamps[0]) / 1000;
      // Fra 1. løfts afslutning til N. løfts afslutning er der (N - 1) intervaller; hvis vi har firstBarLoadedAt bruger vi hele spændet / completedLifts
      if (logEntry?.firstBarLoadedAt && logEntry.firstBarLoadedAt < timestamps[0]) {
        actualSecPerLift = Math.round(((timestamps[timestamps.length - 1] - logEntry.firstBarLoadedAt) / 1000) / completedLifts);
      } else {
        actualSecPerLift = Math.round(spanSec / (timestamps.length - 1));
      }
      // Beskyt mod urealistiske outliers hvis man lige klikkede 3 løft igennem på 2 sekunder i en test
      actualSecPerLift = Math.max(5, actualSecPerLift);
    } else if (completedLifts === 1 && logEntry?.firstBarLoadedAt && timestamps[0] > logEntry.firstBarLoadedAt) {
      actualSecPerLift = Math.max(5, Math.round((timestamps[0] - logEntry.firstBarLoadedAt) / 1000));
    }

    // Status for gruppen: 'upcoming' | 'in_progress' | 'completed' | 'empty'
    let status = 'upcoming';
    if (totalAttempts === 0) {
      status = 'empty';
    } else if (remainingLifts === 0 && completedLifts > 0) {
      status = 'completed';
    } else if (
      completedLifts > 0 ||
      (Number(state.currentGroup) === grpNums[0] && state.currentDiscipline === disc && state.barLoaded)
    ) {
      status = 'in_progress';
    }

    // Beregn Faktisk / Projected Start & Slut (i dags-minutter)
    let actualOrProjStartMin = null;
    let actualOrProjEndMin = null;
    let isProjectedStart = true;
    let isProjectedEnd = true;

    const paceForRemainingSec = (actualSecPerLift && actualSecPerLift >= 20 && actualSecPerLift <= 240)
      ? actualSecPerLift
      : targetSecPerLift;

    if (status === 'completed') {
      actualOrProjStartMin = firstTs ? timestampToDayMinutes(firstTs) : (runningProjectedCursor ?? plannedStartMin);
      actualOrProjEndMin = lastTs ? timestampToDayMinutes(lastTs) : (actualOrProjStartMin !== null ? actualOrProjStartMin + plannedLiftDurationMin : null);
      isProjectedStart = !firstTs;
      isProjectedEnd = !lastTs;
    } else if (status === 'in_progress') {
      actualOrProjStartMin = firstTs ? timestampToDayMinutes(firstTs) : (runningProjectedCursor ?? nowDayMins);
      isProjectedStart = !firstTs;
      const baseNow = lastTs ? Math.max(nowDayMins, timestampToDayMinutes(lastTs)) : nowDayMins;
      actualOrProjEndMin = baseNow + (remainingLifts * paceForRemainingSec) / 60;
      isProjectedEnd = true;
    } else {
      // Kommende gruppe
      if (runningProjectedCursor !== null && plannedStartMin !== null) {
        // Hvis stævnet allerede er i gang (der findes gennemførte løft tidligere), følger næste gruppe strømmen (runningProjectedCursor),
        // ellers bruger vi planlagt start eller cursor hvis tidsplanen allerede skrider
        const anyStartedBefore = rows.some(r => r.isLift && (r.status === 'completed' || r.status === 'in_progress'));
        actualOrProjStartMin = anyStartedBefore ? runningProjectedCursor : Math.max(plannedStartMin, runningProjectedCursor);
      } else {
        actualOrProjStartMin = runningProjectedCursor ?? plannedStartMin;
      }
      actualOrProjEndMin = actualOrProjStartMin !== null ? actualOrProjStartMin + plannedLiftDurationMin : null;
      isProjectedStart = true;
      isProjectedEnd = true;
    }

    if (actualOrProjEndMin !== null) {
      runningProjectedCursor = actualOrProjEndMin + transitionBreakAfter;
    }

    // Difference ift. planlagt sluttid (negativ = foran tidsplan = grøn, positiv = forsinket = rød, ligesom PowerliftingLive!)
    let diffMin = null;
    if (plannedEndMin !== null && actualOrProjEndMin !== null) {
      diffMin = Math.round(actualOrProjEndMin - plannedEndMin);
    }

    rows.push({
      idx,
      item,
      isLift: true,
      disc,
      grpNums,
      lifterCount: grpLifters.length,
      totalAttempts,
      completedLifts,
      remainingLifts,
      targetSecPerLift,
      actualSecPerLift,
      plannedStartMin,
      plannedEndMin,
      plannedLiftDurationMin: Math.round(plannedLiftDurationMin),
      transitionBreakAfter,
      windowSlackMin,
      scheduleGapWarning,
      actualOrProjStartMin,
      actualOrProjEndMin,
      isProjectedStart,
      isProjectedEnd,
      diffMin,
      status
    });
  }

  // Find næste kommende løftegruppe (til hurtig speaker-boks øverst!)
  const activeLiftRow = rows.find(r => r.isLift && r.status === 'in_progress') || null;
  const nextUpcomingLiftRow = rows.find((r, i) =>
    r.isLift &&
    r.status === 'upcoming' &&
    r.totalAttempts > 0 &&
    (!activeLiftRow || i > activeLiftRow.idx)
  ) || null;

  const warningsCount = rows.filter(r => r.scheduleGapWarning).length;

  return {
    cfg,
    rows,
    activeLiftRow,
    nextUpcomingLiftRow,
    warningsCount
  };
}

/**
 * Opdaterer klokkeslættene i eksisterende programliste ud fra første punkts starttid,
 * antallet af løftere i hver gruppe samt indstillingerne (sek/løft + 5m gruppepause + 10m disciplinpause).
 * Bevarer rækkefølge, titler, pauser og weigh-ins!
 */
export function recalculateScheduleTimesInPlace(schedule, lifters, cfg) {
  if (!Array.isArray(schedule) || schedule.length === 0) return;
  const activeLifters = (lifters || []).filter(l => l.active !== false);

  const secFor = (disc) => {
    if (disc === 'BP') return Math.max(15, Number(cfg.secBP) || 60);
    if (disc === 'DL') return Math.max(15, Number(cfg.secDL) || 60);
    return Math.max(15, Number(cfg.secSQ) || 60);
  };

  let cursorMin = parseClockToMinutes(schedule[0].time);
  if (cursorMin === null) cursorMin = 9 * 60;

  for (let i = 0; i < schedule.length; i++) {
    const cur = schedule[i];
    const next = schedule[i + 1] || null;

    // Bevar eksisterende varighed på pauser/weigh-ins hvis muligt, ellers defaultBreakMin
    let nonLiftDuration = Number(cfg.defaultBreakMin) || 20;
    if (cur.type !== 'lift' && next) {
      const oldCurMin = parseClockToMinutes(cur.time);
      const oldNextMin = parseClockToMinutes(next.time);
      if (oldCurMin !== null && oldNextMin !== null && oldNextMin > oldCurMin && (oldNextMin - oldCurMin) <= 120) {
        nonLiftDuration = oldNextMin - oldCurMin;
      }
    }

    cur.time = formatMinutesToClock(cursorMin);

    if (cur.type !== 'lift') {
      cursorMin += nonLiftDuration;
    } else {
      const disc = cur.discipline || 'SQ';
      const grpNums = Array.isArray(cur.groups) && cur.groups.length > 0 ? cur.groups.map(Number) : [1];
      const grpLifters = activeLifters.filter(l => grpNums.includes(Number(l.group)));
      let attempts = 0;
      for (const l of grpLifters) {
        const { statuses } = getDisciplineData(l, disc);
        for (let r = 0; r < 3; r++) {
          if (statuses[r] !== 'skip') attempts++;
        }
      }
      // Hvis gruppen endnu ikke har importerede løftere, antag 5 løftere (15 løft) som pladsholder
      if (attempts === 0) attempts = 15;

      const liftMins = Math.ceil((attempts * secFor(disc)) / 60);
      let breakAfter = 0;
      if (next && next.type === 'lift') {
        breakAfter = next.discipline !== disc
          ? (Number(cfg.discBreakMin) ?? 10)
          : (Number(cfg.groupBreakMin) ?? 5);
      }
      cursorMin += liftMins + breakAfter;
    }
  }
}
