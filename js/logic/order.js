export function getDisciplineData(lifter, discipline) {
  if (discipline === 'BP') return { weights: lifter.bp, statuses: lifter.bpStatus };
  if (discipline === 'DL') return { weights: lifter.dl, statuses: lifter.dlStatus };
  return { weights: lifter.sq, statuses: lifter.sqStatus };
}

export function getQueueForGroup(lifters, group, discipline) {
  const groupLifters = lifters.filter(l => Number(l.group) === Number(group) && l.active !== false);
  const pendingAttempts = [];

  for (let round = 0; round < 3; round++) {
    const roundItems = [];
    for (const lifter of groupLifters) {
      const { weights, statuses } = getDisciplineData(lifter, discipline);
      const status = statuses[round];
      const weight = Number(weights[round]) || 0;
      if (status === 'pending' && weight > 0) {
        const reliftKey = `${discipline}${round}`;
        const reliftEndTs = Number(lifter.reliftAtEnd?.[reliftKey] || 0);
        roundItems.push({
          lifterId: lifter.id,
          lifter,
          discipline,
          round,
          attemptNumber: round + 1,
          weight,
          lot: Number(lifter.lot) || 999,
          isReliftEnd: reliftEndTs > 0,
          reliftEndTs
        });
      }
    }

    roundItems.sort((a, b) => {
      // Løftere der har fået "Ny chance til sidst i runden" placeres bagerst i runden
      if (a.isReliftEnd !== b.isReliftEnd) return a.isReliftEnd ? 1 : -1;
      if (a.isReliftEnd && b.isReliftEnd && a.reliftEndTs !== b.reliftEndTs) {
        return a.reliftEndTs - b.reliftEndTs;
      }
      if (a.weight !== b.weight) return a.weight - b.weight;
      if (a.lot !== b.lot) return a.lot - b.lot;
      return String(a.lifterId).localeCompare(String(b.lifterId));
    });

    pendingAttempts.push(...roundItems);
  }

  return pendingAttempts;
}

export function getNextAttemptOptions(lastWeight, lastStatus) {
  const base = Number(lastWeight) || 25;
  const minNext = lastStatus === 'good' ? base + 2.5 : base;
  const options = [];
  for (let i = 0; i < 8; i++) {
    options.push(minNext + i * 2.5);
  }
  return { minNext, options };
}

/**
 * IPF Dødløft 3. forsøg-regel:
 * En løfter må ændre sit indmeldte 3. dødløft op til 2 gange (op eller ned),
 * MEN vægten må ikke sænkes under:
 *  1) Minimum tilladte vægt efter DL2 (DL2 ved underkendt, DL2 + 2.5 kg ved godkendt)
 *  2) Hvad stangen allerede er på i 3. runde af Dødløft (hvis 3. runde er startet i gruppen).
 */
export function getDL3ChangeConstraints(lifter, groupLifters, activeAttempt, barLoaded) {
  const dl2Weight = Number(lifter.dl[1]) || Number(lifter.dl[0]) || 20;
  const dl2Status = lifter.dlStatus[1];
  const minFromDL2 = dl2Status === 'good' ? dl2Weight + 2.5 : dl2Weight;

  // Tjek om 3. runde i DL allerede er i gang i gruppen: find højeste allerede gennemførte DL3 eller nuværende stang på DL3
  let currentRound3Floor = 0;
  for (const gl of groupLifters) {
    if (gl.dlStatus[2] === 'good' || gl.dlStatus[2] === 'bad') {
      if (Number(gl.dl[2]) > currentRound3Floor) currentRound3Floor = Number(gl.dl[2]);
    }
  }
  if (activeAttempt && activeAttempt.discipline === 'DL' && activeAttempt.round === 2 && barLoaded) {
    if (activeAttempt.weight > currentRound3Floor) currentRound3Floor = activeAttempt.weight;
  }

  const minAllowed = Math.max(minFromDL2, currentRound3Floor);
  const used = Number(lifter.dl3ChangesUsed || 0);
  const isLockedOnPlatform = Boolean(
    activeAttempt &&
    activeAttempt.lifterId === lifter.id &&
    activeAttempt.discipline === 'DL' &&
    activeAttempt.round === 2 &&
    barLoaded
  );

  return {
    used,
    remaining: Math.max(0, 2 - used),
    minAllowed,
    minFromDL2,
    currentRound3Floor,
    isLockedOnPlatform,
    canChange: used < 2 && !isLockedOnPlatform && lifter.dlStatus[2] === 'pending' && Number(lifter.dl[2]) > 0
  };
}
