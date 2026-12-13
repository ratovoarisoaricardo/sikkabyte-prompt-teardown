// Pair 1 Fixed: Integer paise arithmetic + exact half-up rounding to nearest paisa
const assert = require('node:assert/strict');

/**
 * Adds 18% GST to a processing fee given in integer paise,
 * rounding halves up to the nearest paisa using exact integer arithmetic.
 * @param {number} feePaise Non-negative integer fee in paise
 * @returns {{ totalPaise: number, formattedRupees: string }}
 */
function feeWithGst(feePaise) {
  if (!Number.isSafeInteger(feePaise) || feePaise < 0) {
    throw new RangeError('feePaise must be a non-negative safe integer');
  }
  // Exact integer math for 1.18x: (feePaise * 118 + 50) / 100 rounded half-up
  const totalBig = (BigInt(feePaise) * 118n + 50n) / 100n;
  const totalPaise = Number(totalBig);
  const rupees = Math.floor(totalPaise / 100);
  const paise = String(totalPaise % 100).padStart(2, '0');
  return { totalPaise, formattedRupees: `${rupees}.${paise}` };
}

// Boundary & claim tests
const cases = [
  { feePaise: 0, expectedPaise: 0, expectedStr: '0.00', note: 'zero fee' },
  { feePaise: 25, expectedPaise: 30, expectedStr: '0.30', note: 'exact .5 paisa (29.5 -> 30 half-up)' },
  { feePaise: 50, expectedPaise: 59, expectedStr: '0.59', note: 'exact integer result (59.0)' },
  { feePaise: 8475, expectedPaise: 10001, expectedStr: '100.01', note: 'exact .5 paisa (10000.5 -> 10001 half-up)' },
  { feePaise: 49900, expectedPaise: 58882, expectedStr: '588.82', note: '499.00 INR' },
  { feePaise: 124975, expectedPaise: 147471, expectedStr: '1474.71', note: '1249.75 INR (147470.5 -> 147471 half-up)' },
];

for (const c of cases) {
  const res = feeWithGst(c.feePaise);
  assert.equal(res.totalPaise, c.expectedPaise, c.note);
  assert.equal(res.formattedRupees, c.expectedStr, c.note);
  console.log(`PASS feeWithGst(${c.feePaise} paise) -> ${res.totalPaise} paise ('${res.formattedRupees}') [${c.note}]`);
}
