export const FORMULAS = {
  dots: {
    shortName: 'DOTS',
    name: 'DOTS (Moderne standard)',
    calculate(sex, bw, weightKg, _isRaw = true, _discipline = 'all') {
      if (!bw || bw <= 0 || !weightKg || weightKg <= 0) return 0;
      // Mx benytter den fælles åbne kurve, så alle i Mx konkurrerer på præcis samme kropsvægt-skala
      const isFemale = sex === 'F';
      const b = isFemale ? Math.min(Math.max(bw, 40), 150) : Math.min(Math.max(bw, 40), 210);
      const c = isFemale
        ? [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706]
        : [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.0000010930];
      const denom = c[0] + c[1] * b + c[2] * Math.pow(b, 2) + c[3] * Math.pow(b, 3) + c[4] * Math.pow(b, 4);
      return denom > 0 ? (500 / denom) * weightKg : 0;
    }
  },
  ipfgl: {
    shortName: 'IPF GL',
    name: 'IPF GL Points (Goodlift — Raw / Udstyr)',
    calculate(sex, bw, weightKg, isRaw = true, discipline = 'all') {
      if (!bw || bw <= 0 || !weightKg || weightKg <= 0) return 0;
      const isFemale = sex === 'F';
      let params;
      if (discipline === 'BP') {
        // Officielle IPF GL Single-Lift Bænkpres koefficienter
        if (isRaw !== false) {
          params = isFemale
            ? [142.40398, 442.52671, 0.04724]
            : [320.98041, 281.40258, 0.01008];
        } else {
          params = isFemale
            ? [221.82209, 357.00377, 0.02937]
            : [381.22073, 733.79378, 0.02398];
        }
      } else {
        // Officielle IPF GL 3-kamp koefficienter
        if (isRaw !== false) {
          params = isFemale
            ? [610.32796, 1045.59282, 0.03048]
            : [1199.72839, 1025.18162, 0.00921];
        } else {
          params = isFemale
            ? [758.63878, 949.31382, 0.02435]
            : [1236.25115, 1449.21864, 0.01644];
        }
      }
      const [A, B, C] = params;
      const denom = A - B * Math.exp(-C * bw);
      return denom > 0 ? Math.max(0, (100 / denom) * weightKg) : 0;
    }
  },
  wilks: {
    shortName: 'Wilks',
    name: 'Wilks (Klassisk / PowerliftingLive)',
    calculate(sex, bw, weightKg, _isRaw = true, _discipline = 'all') {
      if (!bw || bw <= 0 || !weightKg || weightKg <= 0) return 0;
      const isFemale = sex === 'F';
      const x = Math.min(Math.max(bw, 40), isFemale ? 150 : 205);
      const c = isFemale
        ? [594.31747775582, -27.23842536447, 0.82112226871, -0.00930733913, 0.00004731582, -0.00000009054]
        : [-216.0475144, 16.2606339, -0.002388645, -0.00113732, 0.00000701863, -0.00000001291];
      const denom = c[0] + c[1] * x + c[2] * Math.pow(x, 2) + c[3] * Math.pow(x, 3) + c[4] * Math.pow(x, 4) + c[5] * Math.pow(x, 5);
      return denom > 0 ? (500 / denom) * weightKg : 0;
    }
  }
};

export const DEFAULT_WEIGHT_CLASSES = {
  M: [53, 59, 66, 74, 83, 93, 105, 120],
  F: [43, 47, 52, 57, 63, 69, 76, 84],
  Mx: [53, 59, 66, 74, 83, 93, 105, 120]
};

export const DEFAULT_DIVISIONS = ['Sub-Jr', 'Junior', 'Senior', 'M1', 'M2', 'M3', 'M4'];

export const RULE_PRESETS = {
  ipf: {
    name: 'IPF / Dansk Styrkeløft Forbund (Moderne standard)',
    weightClasses: {
      M: [53, 59, 66, 74, 83, 93, 105, 120],
      F: [43, 47, 52, 57, 63, 69, 76, 84],
      Mx: [53, 59, 66, 74, 83, 93, 105, 120]
    },
    divisions: ['Sub-Jr', 'Junior', 'Senior', 'M1', 'M2', 'M3', 'M4']
  },
  traditional: {
    name: 'Traditional Rules (52, 56, 60, 67.5, 75, 82.5, 90, 100…)',
    weightClasses: {
      M: [52, 56, 60, 67.5, 75, 82.5, 90, 100, 110, 125, 140],
      F: [44, 48, 52, 56, 60, 67.5, 75, 82.5, 90, 100],
      Mx: [52, 56, 60, 67.5, 75, 82.5, 90, 100, 110, 125, 140]
    },
    divisions: ['Ungdom', 'Junior', 'Senior', 'M1', 'M2', 'M3', 'M4']
  },
  vih_open: {
    name: 'Højskole / Forenklede klasser',
    weightClasses: {
      M: [66, 74, 83, 93, 105],
      F: [57, 63, 69, 76, 84],
      Mx: [63, 74, 83, 93, 105]
    },
    divisions: ['Junior', 'Senior', 'Master']
  }
};

export const AGE_CORRECTION_MODES = {
  none: {
    name: 'Ingen alderskorrektion (Standard — alle faktor 1,00)'
  },
  foster_mcculloch: {
    name: 'Foster-McCulloch (Ungdom 14–22 år & Masters 40+ år)'
  },
  mcculloch: {
    name: 'Kun Masters 40+ (McCulloch — kun 40+ år korrigeres)'
  }
};

// Foster (14–22 år) og McCulloch (40–90 år) alderskoefficienter (OpenLifter / OpenPowerlifting standard)
const FOSTER_YOUTH_TABLE = {
  14: 1.23, 15: 1.18, 16: 1.13, 17: 1.08, 18: 1.06,
  19: 1.04, 20: 1.03, 21: 1.02, 22: 1.01, 23: 1.00
};

const MCCULLOCH_MASTERS_TABLE = {
  40: 1.000, 41: 1.010, 42: 1.020, 43: 1.031, 44: 1.043,
  45: 1.055, 46: 1.068, 47: 1.082, 48: 1.097, 49: 1.113,
  50: 1.130, 51: 1.147, 52: 1.165, 53: 1.184, 54: 1.204,
  55: 1.225, 56: 1.246, 57: 1.268, 58: 1.291, 59: 1.315,
  60: 1.340, 61: 1.366, 62: 1.393, 63: 1.421, 64: 1.450,
  65: 1.480, 66: 1.511, 67: 1.543, 68: 1.576, 69: 1.610,
  70: 1.645, 71: 1.681, 72: 1.718, 73: 1.756, 74: 1.795,
  75: 1.835, 76: 1.876, 77: 1.918, 78: 1.961, 79: 2.005,
  80: 2.050
};

export function getAgeCoefficient(age, mode = 'none') {
  if (!mode || mode === 'none' || age === null || age === undefined || Number.isNaN(Number(age))) {
    return 1.0;
  }
  const intAge = Math.floor(Number(age));
  if (intAge <= 0) return 1.0;

  if (mode === 'foster_mcculloch' && intAge < 23) {
    if (intAge <= 14) return FOSTER_YOUTH_TABLE[14];
    return FOSTER_YOUTH_TABLE[intAge] || 1.0;
  }

  if ((mode === 'foster_mcculloch' || mode === 'mcculloch') && intAge >= 40) {
    if (intAge <= 80) return MCCULLOCH_MASTERS_TABLE[intAge] || 1.0;
    const extraYears = Math.min(intAge - 80, 20);
    return Number((2.050 + extraYears * 0.045).toFixed(3));
  }

  return 1.0;
}

export function calculateLifterAge(lifter, meetDateStr = '') {
  if (!lifter) return null;
  const bd = String(lifter.birthDate || '').trim();
  if (bd) {
    // Understøt YYYY-MM-DD eller ren 4-cifret årgang YYYY
    const refDate = meetDateStr && /^\d{4}-\d{2}-\d{2}$/.test(meetDateStr)
      ? new Date(meetDateStr + 'T12:00:00')
      : new Date();

    if (/^\d{4}$/.test(bd)) {
      const yr = parseInt(bd, 10);
      const ageYr = refDate.getFullYear() - yr;
      return ageYr > 0 && ageYr < 120 ? ageYr : null;
    }

    const parsed = new Date(bd.includes('T') ? bd : bd + 'T12:00:00');
    if (!Number.isNaN(parsed.getTime())) {
      let age = refDate.getFullYear() - parsed.getFullYear();
      const mDiff = refDate.getMonth() - parsed.getMonth();
      if (mDiff < 0 || (mDiff === 0 && refDate.getDate() < parsed.getDate())) {
        age--;
      }
      return age > 0 && age < 120 ? age : null;
    }
  }

  if (lifter.age !== undefined && lifter.age !== null && lifter.age !== '' && Number(lifter.age) > 0) {
    return Math.floor(Number(lifter.age));
  }
  return null;
}

export function getConfiguredDivisions(settings) {
  if (Array.isArray(settings?.divisions) && settings.divisions.length > 0) {
    return settings.divisions;
  }
  return DEFAULT_DIVISIONS;
}

export function getConfiguredWeightClasses(settings) {
  const wc = settings?.weightClasses;
  return {
    M: Array.isArray(wc?.M) && wc.M.length > 0 ? wc.M : DEFAULT_WEIGHT_CLASSES.M,
    F: Array.isArray(wc?.F) && wc.F.length > 0 ? wc.F : DEFAULT_WEIGHT_CLASSES.F,
    Mx: Array.isArray(wc?.Mx) && wc.Mx.length > 0 ? wc.Mx : DEFAULT_WEIGHT_CLASSES.Mx
  };
}

export function resolveAutoDivisionFromAge(age, divisions = DEFAULT_DIVISIONS) {
  const has = (name) => divisions.some(d => d.toLowerCase() === name.toLowerCase());
  const pick = (preferred, fallback = 'Senior') => {
    for (const p of preferred) {
      const match = divisions.find(d => d.toLowerCase() === p.toLowerCase());
      if (match) return match;
    }
    return has(fallback) ? divisions.find(d => d.toLowerCase() === fallback.toLowerCase()) : (divisions[0] || fallback);
  };

  if (age === null || age === undefined) {
    return pick(['Senior', 'Open', 'Åben'], 'Senior');
  }
  if (age <= 18) return pick(['Sub-Jr', 'Ungdom', 'Youth', 'Junior'], 'Senior');
  if (age <= 23) return pick(['Junior', 'Ungdom'], 'Senior');
  if (age <= 39) return pick(['Senior', 'Open', 'Åben'], 'Senior');
  if (age <= 49) return pick(['M1', 'Master 1', 'Master', 'Masters'], 'Senior');
  if (age <= 59) return pick(['M2', 'Master 2', 'Master', 'Masters'], 'Senior');
  if (age <= 69) return pick(['M3', 'Master 3', 'Master', 'Masters'], 'Senior');
  return pick(['M4', 'Master 4', 'Master', 'Masters'], 'Senior');
}

export function resolveLifterDivision(lifter, settings = null) {
  const divisions = getConfiguredDivisions(settings);
  const explicit = String(lifter?.division || '').trim();
  if (explicit && explicit.toUpperCase() !== 'AUTO') {
    return explicit;
  }
  const age = calculateLifterAge(lifter, settings?.meetDate);
  return resolveAutoDivisionFromAge(age, divisions);
}

export function getEffectiveSex(lifter, settings = null) {
  if (settings?.forceAllMx) return 'Mx';
  const s = String(lifter?.sex || 'M').trim();
  if (s === 'F' || s === 'Mx') return s;
  return 'M';
}

export function formatSexShort(sex) {
  if (sex === 'F') return 'K';
  if (sex === 'Mx') return 'Mx';
  return 'M';
}

export function formatSexLabel(sex) {
  if (sex === 'F') return 'Kvinder';
  if (sex === 'Mx') return 'Mx';
  return 'Mænd';
}

export function getWeightClass(sex, bw, customClasses = DEFAULT_WEIGHT_CLASSES) {
  const sexLabel = formatSexLabel(sex);
  const shortUnknown = sex === 'F' ? 'K' : (sex === 'Mx' ? 'Mx' : 'M');
  if (!bw || bw <= 0) return `Ukendt vægtklasse (${shortUnknown})`;

  const classes = (customClasses && customClasses[sex] && customClasses[sex].length > 0)
    ? customClasses[sex]
    : (DEFAULT_WEIGHT_CLASSES[sex] || DEFAULT_WEIGHT_CLASSES.M);

  const sorted = [...classes].map(Number).filter(n => n > 0).sort((a, b) => a - b);
  for (const limit of sorted) {
    const lbl = String(limit).replace('.', ',');
    if (bw <= limit) return `-${lbl} kg ${sexLabel}`;
  }
  const max = String(sorted[sorted.length - 1] || 120).replace('.', ',');
  return `+${max} kg ${sexLabel}`;
}

export function getWeightClassSortOrder(sex, bw, customClasses = DEFAULT_WEIGHT_CLASSES) {
  const sexOffset = sex === 'F' ? 0 : (sex === 'Mx' ? 1000 : 2000);
  if (!bw || bw <= 0) return sexOffset + 999;
  const classes = (customClasses && customClasses[sex] && customClasses[sex].length > 0)
    ? customClasses[sex]
    : (DEFAULT_WEIGHT_CLASSES[sex] || DEFAULT_WEIGHT_CLASSES.M);
  const sorted = [...classes].map(Number).filter(n => n > 0).sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    if (bw <= sorted[i]) return sexOffset + sorted[i];
  }
  return sexOffset + 500;
}

/**
 * Beregner alle statistikker, point, alderskorrektion, kategori, vægtklasse og enkelt-disciplin point.
 * Andet argument kan enten være hele `s.settings`-objektet ELLER en `formulaKey`-streng ('dots', 'ipfgl', 'wilks').
 */
export function computeLifterStats(lifter, settingsOrFormula = 'dots') {
  const settingsObj = typeof settingsOrFormula === 'object' && settingsOrFormula !== null
    ? settingsOrFormula
    : { formula: settingsOrFormula || 'dots' };

  const formulaKey = settingsObj.formula || 'dots';
  const ageCorrectionMode = settingsObj.ageCorrection || 'none';
  const weightClassesCfg = getConfiguredWeightClasses(settingsObj);

  const isRaw = lifter.raw !== false;
  const effectiveSex = getEffectiveSex(lifter, settingsObj);
  const age = calculateLifterAge(lifter, settingsObj.meetDate);
  const ageCoeff = getAgeCoefficient(age, ageCorrectionMode);
  const division = resolveLifterDivision(lifter, settingsObj);

  const bestOf = (arr, statuses) => {
    let best = 0;
    for (let i = 0; i < 3; i++) {
      if (statuses[i] === 'good' && Number(arr[i]) > best) best = Number(arr[i]);
    }
    return best;
  };

  const bombedOut = (statuses) =>
    statuses[0] === 'bad' && statuses[1] === 'bad' && statuses[2] === 'bad';

  const bombedSQ = bombedOut(lifter.sqStatus);
  const bombedBP = bombedOut(lifter.bpStatus);
  const bombedDL = bombedOut(lifter.dlStatus);

  const bestSQ = bestOf(lifter.sq, lifter.sqStatus);
  const bestBP = bestOf(lifter.bp, lifter.bpStatus);
  const bestDL = bestOf(lifter.dl, lifter.dlStatus);

  const isDisqualified = bombedSQ || bombedBP || bombedDL;
  const total = isDisqualified ? 0 : (bestSQ + bestBP + bestDL);

  const forecastLift = (arr, statuses) => {
    let projected = bestOf(arr, statuses);
    for (let i = 0; i < 3; i++) {
      if (statuses[i] === 'pending') {
        const explicitW = Number(arr[i]) || 0;
        if (explicitW > 0) {
          if (explicitW > projected) projected = explicitW;
        } else if (i > 0 && (statuses[i - 1] === 'good' || statuses[i - 1] === 'bad')) {
          const prevW = Number(arr[i - 1]) || 0;
          if (prevW > 0) {
            const minNext = statuses[i - 1] === 'good' ? prevW + 2.5 : prevW;
            if (minNext > projected) projected = minNext;
          }
        }
      }
    }
    return projected;
  };

  const fSQ = bombedSQ ? 0 : forecastLift(lifter.sq, lifter.sqStatus);
  const fBP = bombedBP ? 0 : forecastLift(lifter.bp, lifter.bpStatus);
  const fDL = bombedDL ? 0 : forecastLift(lifter.dl, lifter.dlStatus);
  const forecastTotal = isDisqualified ? 0 : (fSQ + fBP + fDL);

  const formula = FORMULAS[formulaKey] || FORMULAS.dots;

  const calcPts = (fObj, wKg, disc = 'all') =>
    wKg > 0 ? fObj.calculate(effectiveSex, lifter.bw, wKg, isRaw, disc) * ageCoeff : 0;

  const points = calcPts(formula, total, 'all');
  const forecastPoints = calcPts(formula, forecastTotal, 'all');

  const dotsPoints = calcPts(FORMULAS.dots, total, 'all');
  const forecastDotsPoints = calcPts(FORMULAS.dots, forecastTotal, 'all');

  // Enkelt-disciplin point (inkl. officiel IPF Bench GL når formula === 'ipfgl' og disc === 'BP')
  const sqPoints = calcPts(formula, bestSQ, 'SQ');
  const bpPoints = calcPts(formula, bestBP, 'BP');
  const dlPoints = calcPts(formula, bestDL, 'DL');

  const fSqPoints = calcPts(formula, fSQ, 'SQ');
  const fBpPoints = calcPts(formula, fBP, 'BP');
  const fDlPoints = calcPts(formula, fDL, 'DL');

  const sqDots = calcPts(FORMULAS.dots, bestSQ, 'SQ');
  const bpDots = calcPts(FORMULAS.dots, bestBP, 'BP');
  const dlDots = calcPts(FORMULAS.dots, bestDL, 'DL');

  const fSqDots = calcPts(FORMULAS.dots, fSQ, 'SQ');
  const fBpDots = calcPts(FORMULAS.dots, fBP, 'BP');
  const fDlDots = calcPts(FORMULAS.dots, fDL, 'DL');

  return {
    isRaw,
    effectiveSex,
    age,
    ageCoeff,
    division,
    bombedSQ,
    bombedBP,
    bombedDL,
    bestSQ,
    bestBP,
    bestDL,
    fSQ,
    fBP,
    fDL,
    total,
    points,
    dotsPoints,
    forecastTotal,
    forecastPoints,
    forecastDotsPoints,
    sqPoints,
    bpPoints,
    dlPoints,
    fSqPoints,
    fBpPoints,
    fDlPoints,
    sqDots,
    bpDots,
    dlDots,
    fSqDots,
    fBpDots,
    fDlDots,
    isDisqualified,
    weightClass: getWeightClass(effectiveSex, lifter.bw, weightClassesCfg),
    weightClassOrder: getWeightClassSortOrder(effectiveSex, lifter.bw, weightClassesCfg)
  };
}
