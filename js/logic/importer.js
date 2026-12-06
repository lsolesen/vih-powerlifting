export function cleanNumber(raw) {
  if (raw === undefined || raw === null) return 0;
  const str = String(raw).trim().replace(',', '.');
  const match = str.match(/-?\d+(\.\d+)?/);
  return match ? parseFloat(match[0]) : 0;
}

export function parseSex(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s.startsWith('f') || s.startsWith('k') || s.startsWith('d') || s.includes('pige') || s.includes('kvinde')) {
    return 'F';
  }
  return 'M';
}

export function parseVIHSpreadsheet(rawText, options = { skipNonParticipants: true }) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const delimiter = firstLine.includes('\t') ? '\t' : (firstLine.includes(';') ? ';' : ',');
  const rows = lines.map(line => line.split(delimiter).map(cell => cell.trim()));

  let startIdx = 0;
  const headerProbe = rows[0].join(' ').toLowerCase();
  let colMap = {
    firstName: 0,
    lastName: 1,
    studentNo: 2,
    sex: 3,
    participating: 4,
    sq1: 5,
    bp1: 6,
    dl1: 7,
    bw: 8,
    helperInfo: 9,
    comment: 10,
    group: 11
  };

  if (headerProbe.includes('fornavn') || headerProbe.includes('squat') || headerProbe.includes('navn')) {
    startIdx = 1;
    rows[0].forEach((h, idx) => {
      const low = h.toLowerCase();
      if (low.includes('fornavn') || low === 'name' || low === 'navn') colMap.firstName = idx;
      else if (low.includes('efternavn')) colMap.lastName = idx;
      else if (low.includes('elevnum')) colMap.studentNo = idx;
      else if (low.includes('køn') || low === 'sex') colMap.sex = idx;
      else if (low.includes('deltager')) colMap.participating = idx;
      else if (low.includes('squat') || low === 'sq1' || low === 'sq') colMap.sq1 = idx;
      else if (low.includes('bænk') || low.includes('bench') || low === 'bp1' || low === 'bp') colMap.bp1 = idx;
      else if (low.includes('død') || low.includes('dead') || low === 'dl1' || low === 'dl') colMap.dl1 = idx;
      else if (low.includes('kropsvægt') || low.includes('body') || low === 'bw') colMap.bw = idx;
      else if (low.includes('hjælp')) colMap.helperInfo = idx;
      else if (low.includes('kommentar')) colMap.comment = idx;
      else if (low.includes('gruppe') || low.includes('group') || low.includes('flight')) colMap.group = idx;
    });
  }

  const imported = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i];
    const firstName = r[colMap.firstName] || '';
    const lastName = colMap.lastName !== colMap.firstName ? (r[colMap.lastName] || '') : '';
    const fullName = `${firstName} ${lastName}`.trim();
    if (!fullName) continue;

    const partCol = (r[colMap.participating] || '').toLowerCase();
    const helperCol = (r[colMap.helperInfo] || '').toLowerCase();

    const explicitlyNo = partCol.startsWith('nej') || partCol === 'no';
    if (options.skipNonParticipants && explicitlyNo) continue;

    const sq1 = cleanNumber(r[colMap.sq1]);
    const bp1 = cleanNumber(r[colMap.bp1]);
    const dl1 = cleanNumber(r[colMap.dl1]);
    const bw = cleanNumber(r[colMap.bw]);
    const group = Math.max(1, Math.round(cleanNumber(r[colMap.group]) || 1));

    imported.push(createLifter({
      name: fullName,
      studentNo: r[colMap.studentNo] || '',
      sex: parseSex(r[colMap.sex]),
      bw,
      group,
      lot: i - startIdx + 1,
      sq1,
      bp1,
      dl1,
      note: helperCol.includes('deltager ikke') ? 'Tjek deltagelse' : (r[colMap.comment] || '')
    }));
  }

  return imported;
}

export function createLifter({
  id,
  name,
  studentNo = '',
  sex = 'M',
  bw = 75,
  group = 1,
  lot = 1,
  rackSQ = '',
  rackBP = '',
  sq1 = 60,
  bp1 = 40,
  dl1 = 80,
  note = '',
  weighedIn = false
}) {
  return {
    id: id || `lifter_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    studentNo,
    sex,
    bw: Number(bw) || 0,
    group: Number(group) || 1,
    lot: Number(lot) || 1,
    rackSQ,
    rackBP,
    sq: [Number(sq1) || 0, 0, 0],
    bp: [Number(bp1) || 0, 0, 0],
    dl: [Number(dl1) || 0, 0, 0],
    sqStatus: [Number(sq1) > 0 ? 'pending' : 'skip', 'pending', 'pending'],
    bpStatus: [Number(bp1) > 0 ? 'pending' : 'skip', 'pending', 'pending'],
    dlStatus: [Number(dl1) > 0 ? 'pending' : 'skip', 'pending', 'pending'],
    weighedIn: Boolean(weighedIn),
    note,
    active: true
  };
}

export const SAMPLE_VIH_TSV = `Fornavn	Efternavn	Elevnumr	Køn	Deltager	Squat start	Bænkpres start	Dødløft start	Kropsvægt	Hjælpere	Kommentar	Gruppe
Selma Sølvsten	Fuglsang	26564	Female	Ja / Yes	25	22,5	35	68	Jeg hjælper gerne		1
Sigrid	Van Hauen Eriksen	26614	Female	Ja / Yes	40	30	60	68	Jeg er publikum		1
Ida	F. Steffensen	26587	Female	Ja / Yes	45	25	65	69	Jeg hjælper gerne		1
Julie	Toft	26633	Female	Ja / Yes	45	37,5	70 ??	75	Jeg hjælper gerne		1
Anna	Gaarde	26545	Female	Ja / Yes	47,5	35	60	72	Jeg hjælper gerne		1
Thomas	Kolling Wendelboe	26631	Male	Ja / Yes	40	65	100	92	Jeg er publikum		2
Ellen	Westphal Andersen	26605	Female	Ja / Yes	50	35	75	60	Jeg er publikum		2
Malthe	Skovsted-Nielsen	26627	Male	Ja / Yes	60	45	70	74	Jeg er publikum		2
Hannah Amalie	Stenhaug	26693	Female	Ja / Yes	60	47,5	65	75	Jeg er publikum		2
Bjarki Freyr	Sturluson	26602	Male	Ja / Yes	80	75	100	70	Jeg er publikum		3
Aksel	Thomassen	26563	Male	Ja / Yes	80	60	105	73	Jeg er dommer		3
Frederik Brøndum	Hjortshøj	26685	Male	Ja / Yes	80	90	120	85	Jeg hjælper gerne		3
Simon Lindborg	Rettig	26662	Male	Ja / Yes	85	80	110	70	Jeg hjælper gerne		3
Frederik Krarup	Riis	26554	Male	Ja / Yes	90	100	130	84	Jeg er publikum		4
Johan	Lillebæk Elsborg	26588	Male	Ja / Yes	90	80	110	76	Jeg er publikum		4
Carl Oscar	Martin	26539	Male	Ja / Yes	95	80	120	74	Jeg er publikum		4
Daniel	Søby Andersen	26625	Male	Ja / Yes	100	100	100	103	Jeg hjælper gerne		4
Nikolaj Zimmer	Hansen	26593	Male	Ja / Yes	105	80	130	77,8	Jeg hjælper gerne		4`;
