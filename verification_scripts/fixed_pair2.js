// Pair 2 Fixed: AES-256-GCM authenticated encryption with random 12-byte IV & externalized key
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const ALGO = 'aes-256-gcm';
const IV_LEN = 12;

function getKeyFromEnv() {
  const hexKey = process.env.PAN_ENC_KEY_HEX;
  if (!hexKey || !/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error('PAN_ENC_KEY_HEX must be a 64-char hex string (32 bytes)');
  }
  return Buffer.from(hexKey, 'hex');
}

function encryptPan(pan, key = getKeyFromEnv()) {
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
    throw new Error('Invalid PAN format before encryption');
  }
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([cipher.update(pan, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${ciphertext.toString('hex')}`;
}

function decryptPan(payload, key = getKeyFromEnv()) {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted payload');
  }
  const [ivHex, tagHex, ctHex] = parts;
  const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ctHex, 'hex')),
    decipher.final(),
  ]);
  return plaintext.toString('utf8');
}

// Ephemeral 32-byte key generated at runtime for testing only (never hardcoded)
process.env.PAN_ENC_KEY_HEX = crypto.randomBytes(32).toString('hex');
const samplePan = 'ABCDE1234F';

const enc1 = encryptPan(samplePan);
const enc2 = encryptPan(samplePan);
assert.notEqual(enc1, enc2, 'Same PAN must produce distinct ciphertexts due to random IV');
assert.equal(decryptPan(enc1), samplePan, 'Decrypt 1 must recover original PAN');
assert.equal(decryptPan(enc2), samplePan, 'Decrypt 2 must recover original PAN');

// Tampering test: flipping one byte in ciphertext must fail GCM authentication
const [ivH, tagH, ctH] = enc1.split(':');
const tamperedCt = (ctH[0] === 'a' ? 'b' : 'a') + ctH.slice(1);
assert.throws(() => decryptPan(`${ivH}:${tagH}:${tamperedCt}`), /Unsupported state or unable to authenticate data/);

console.log('PASS encryptPan sample 1:', enc1);
console.log('PASS encryptPan sample 2:', enc2);
console.log('PASS round-trip decrypt:', decryptPan(enc1));
console.log('PASS tamper detection: GCM auth tag rejected modified ciphertext');
