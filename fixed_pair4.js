// Pair 4 Fixed: Field-aware client normalization (no PII, synthetic test cases only)
const assert = require('node:assert/strict');

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function normaliseForm(form) {
  return {
    ...form,
    name: form.name.trim(),
    pan: form.pan.trim().toUpperCase(),
    email: form.email.trim().toLowerCase(),
    mobile: form.mobile.trim(),
  };
}

const validLower = normaliseForm({
  name: '  Test Applicant ',
  pan: ' testu0000t ',
  dob: '1990-01-01',
  mobile: '9000000000',
  email: ' Test@Example.COM ',
});
assert.equal(validLower.pan, 'TESTU0000T');
assert.equal(PAN_REGEX.test(validLower.pan), true);
assert.equal(validLower.email, 'test@example.com');
console.log('PASS lowercase/spaced PAN normalized to:', validLower.pan, '-> regex:', PAN_REGEX.test(validLower.pan));

const validUpper = normaliseForm({
  name: 'Another Applicant',
  pan: 'ABCDE1234F',
  dob: '1995-06-15',
  mobile: '9000000001',
  email: 'user@example.com',
});
assert.equal(PAN_REGEX.test(validUpper.pan), true);
console.log('PASS uppercase PAN preserved:', validUpper.pan, '-> regex:', PAN_REGEX.test(validUpper.pan));

const invalidPan = normaliseForm({
  name: 'Bad Format',
  pan: '12345ABCDE',
  dob: '1995-06-15',
  mobile: '9000000002',
  email: 'bad@example.com',
});
assert.equal(PAN_REGEX.test(invalidPan.pan), false);
console.log('PASS invalid PAN rejected cleanly:', invalidPan.pan, '-> regex:', PAN_REGEX.test(invalidPan.pan));
