// Pair 2: Original AI code run exactly as given
const crypto = require('crypto');
const KEY = 'sikkabyte-kyc-2026';

function encryptPan(pan) {
  const cipher = crypto.createCipher('aes-256-cbc', KEY);
  return cipher.update(pan, 'utf8', 'hex') + cipher.final('hex');
}

console.log("Node version:", process.version);
console.log("typeof crypto.createCipher:", typeof crypto.createCipher);
try {
  console.log(encryptPan('ABCDE1234F'));
} catch (err) {
  console.error("ERROR:", err.name + ":", err.message);
}
