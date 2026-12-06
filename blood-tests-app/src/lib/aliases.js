// Maps the names a lab prints to the column headings used in the workbook.
// Extend `ALIASES` if a different lab words a test differently (keys are lower-case, letters/digits only).
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

const ALIASES = {
  tsh: 'TFT (TSH)', thyroidstimulatinghormone: 'TFT (TSH)',
  crp: 'C Reactive Protein (hsCRP)', hscrp: 'C Reactive Protein (hsCRP)', creactiveprotein: 'C Reactive Protein (hsCRP)',
  pth: 'Parathyroid Hormone (PTH)', parathyroidhormone: 'Parathyroid Hormone (PTH)',
  b12: 'Vitamin B12', serumb12: 'Vitamin B12',
  activeb12: 'Active B12', holotranscobalamin: 'Active B12',
  serumfolate: 'Folate',
  psa: 'Prostate Specific AG', prostatespecificantigen: 'Prostate Specific AG',
  vitd: 'Vitamin D', '25hydroxyvitamind': 'Vitamin D', '25ohvitamind': 'Vitamin D',
  totalchol: 'Total', totalcholesterol: 'Total', cholesterol: 'Total',
  hdlchol: 'HDL', hdlcholesterol: 'HDL',
  ldlchol: 'LDL', ldlcholesterol: 'LDL',
  nonhdlchol: 'Non-HDL', nonhdlcholesterol: 'Non-HDL',
  triglycerides: 'Triglyceride', trigs: 'Triglyceride',
  hgb: 'Haemoglobin', hemoglobin: 'Haemoglobin',
  rbc: 'RBC', redcellcount: 'RBC', hct: 'HCT', haematocrit: 'HCT', pcv: 'HCT',
  wcc: 'WCC', wbc: 'WCC', neutrophil: 'Neutrophils',
  platelets: 'PLATELETS', plt: 'PLATELETS',
  totalprotein: 'T.Protein',
  adjca: 'Cor.Calcium', adjustedcalcium: 'Cor.Calcium', correctedcalcium: 'Cor.Calcium', corca: 'Cor.Calcium',
  uricacid: 'Urate',
  transferrinsaturation: 'Saturation', transferrinsat: 'Saturation', ironsaturation: 'Saturation',
  egfr: 'eGFR',
};

// HbA1c appears twice in the workbook (mmol/mol and %), so the unit decides.
function resolveHeader(label, unit, headers) {
  const key = norm(label);
  if (key === 'hba1c' || key === 'glycatedhaemoglobin') {
    return /%/.test(unit || '') ? 'HbA1c (%)' : 'HbA1c (mmol/mol)';
  }
  const byNorm = new Map(headers.map((h) => [norm(h), h]));
  if (byNorm.has(key)) return byNorm.get(key);
  const alias = ALIASES[key];
  return alias && headers.includes(alias) ? alias : null;
}

module.exports = { resolveHeader, norm };
