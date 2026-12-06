export const FORMULAS = {
  dots: {
    shortName: 'DOTS',
    name: 'DOTS (Moderne standard)',
    calculate(sex, bw, total) {
      if (!bw || bw <= 0 || !total || total <= 0) return 0;
      const isFemale = sex === 'F';
      const b = isFemale ? Math.min(Math.max(bw, 40), 150) : Math.min(Math.max(bw, 40), 210);
      const c = isFemale
        ? [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706]
        : [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.0000010930];
      const denom = c[0] + c[1] * b + c[2] * Math.pow(b, 2) + c[3] * Math.pow(b, 3) + c[4] * Math.pow(b, 4);
      return denom > 0 ? (500 / denom) * total : 0;
    }
  },
  ipfgl: {
    shortName: 'IPF GL',
    name: 'IPF GL Points (Goodlift)',
    calculate(sex, bw, total) {
      if (!bw || bw <= 0 || !total || total <= 0) return 0;
      const isFemale = sex === 'F';
      const [A, B, C] = isFemale
        ? [610.32796, 1045.59282, 0.03048]
        : [1199.72839, 1025.18162, 0.00921];
      const denom = A - B * Math.exp(-C * bw);
      return denom > 0 ? Math.max(0, (100 / denom) * total) : 0;
    }
  },
  wilks: {
    shortName: 'Wilks',
    name: 'Wilks (Klassisk / PowerliftingLive)',
    calculate(sex, bw, total) {
      if (!bw || bw <= 0 || !total || total <= 0) return 0;
      const isFemale = sex === 'F';
      const x = Math.min(Math.max(bw, 40), isFemale ? 150 : 205);
      const c = isFemale
        ? [594.31747775582, -27.23842536447, 0.82112226871, -0.00930733913, 0.00004731582, -0.00000009054]
        : [-216.0475144, 16.2606339, -0.002388645, -0.00113732, 0.00000701863, -0.00000001291];
      const denom = c[0] + c[1] * x + c[2] * Math.pow(x, 2) + c[3] * Math.pow(x, 3) + c[4] * Math.pow(x, 4) + c[5] * Math.pow(x, 5);
      return denom > 0 ? (500 / denom) * total : 0;
    }
  }
};

export const DEFAULT_WEIGHT_CLASSES = {
  M: [59, 66, 74, 83, 93, 105, 120],
  F: [47, 52, 57, 63, 69, 76, 84]
};

export function getWeightClass(sex, bw, customClasses = DEFAULT_WEIGHT_CLASSES) {
  if (!bw || bw <= 0) return sex === 'F' ? 'Ukendt vægtklasse (K)' : 'Ukendt vægtklasse (M)';
  const classes = customClasses[sex] || DEFAULT_WEIGHT_CLASSES[sex] || DEFAULT_WEIGHT_CLASSES.M;
  for (const limit of classes) {
    if (bw <= limit) return `-${limit} kg ${sex === 'F' ? 'Kvinder' : 'Mænd'}`;
  }
  const max = classes[classes.length - 1];
  return `+${max} kg ${sex === 'F' ? 'Kvinder' : 'Mænd'}`;
}

export function getWeightClassSortOrder(sex, bw, customClasses = DEFAULT_WEIGHT_CLASSES) {
  const sexOffset = sex === 'F' ? 0 : 1000;
  if (!bw || bw <= 0) return sexOffset + 999;
  const classes = customClasses[sex] || DEFAULT_WEIGHT_CLASSES[sex] || DEFAULT_WEIGHT_CLASSES.M;
  for (let i = 0; i < classes.length; i++) {
    if (bw <= classes[i]) return sexOffset + classes[i];
  }
  return sexOffset + 500;
}

export function computeLifterStats(lifter, formulaKey = 'dots') {
  const bestOf = (arr, statuses) => {
    let best = 0;
    for (let i = 0; i < 3; i++) {
      if (statuses[i] === 'good' && Number(arr[i]) > best) best = Number(arr[i]);
    }
    return best;
  };

  const bombedOut = (statuses) =>
    statuses[0] === 'bad' && statuses[1] === 'bad' && statuses[2] === 'bad';

  const bestSQ = bestOf(lifter.sq, lifter.sqStatus);
  const bestBP = bestOf(lifter.bp, lifter.bpStatus);
  const bestDL = bestOf(lifter.dl, lifter.dlStatus);

  const isDisqualified =
    bombedOut(lifter.sqStatus) ||
    bombedOut(lifter.bpStatus) ||
    bombedOut(lifter.dlStatus);

  const total = isDisqualified ? 0 : (bestSQ + bestBP + bestDL);

  const forecastLift = (arr, statuses) => {
    let projected = bestOf(arr, statuses);
    for (let i = 0; i < 3; i++) {
      if (statuses[i] === 'pending') {
        const explicitW = Number(arr[i]) || 0;
        if (explicitW > 0) {
          if (explicitW > projected) projected = explicitW;
        } else if (i > 0 && (statuses[i - 1] === 'good' || statuses[i - 1] === 'bad')) {
          // Når forrige løft er bedømt, men løfteren endnu ikke har meldt næste vægt ind,
          // regner Forecast med minimums-næstevægten (+2,5 kg ved godkendt / samme vægt ved underkendt)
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

  const fSQ = bombedOut(lifter.sqStatus) ? 0 : forecastLift(lifter.sq, lifter.sqStatus);
  const fBP = bombedOut(lifter.bpStatus) ? 0 : forecastLift(lifter.bp, lifter.bpStatus);
  const fDL = bombedOut(lifter.dlStatus) ? 0 : forecastLift(lifter.dl, lifter.dlStatus);
  const forecastTotal = isDisqualified ? 0 : (fSQ + fBP + fDL);

  const formula = FORMULAS[formulaKey] || FORMULAS.dots;
  const points = total > 0 ? formula.calculate(lifter.sex, lifter.bw, total) : 0;
  const forecastPoints = forecastTotal > 0 ? formula.calculate(lifter.sex, lifter.bw, forecastTotal) : 0;

  const dotsPoints = total > 0 ? FORMULAS.dots.calculate(lifter.sex, lifter.bw, total) : 0;
  const forecastDotsPoints = forecastTotal > 0 ? FORMULAS.dots.calculate(lifter.sex, lifter.bw, forecastTotal) : 0;

  return {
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
    isDisqualified,
    weightClass: getWeightClass(lifter.sex, lifter.bw),
    weightClassOrder: getWeightClassSortOrder(lifter.sex, lifter.bw)
  };
}
