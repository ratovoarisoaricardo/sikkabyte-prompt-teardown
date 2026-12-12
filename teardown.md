# Fintech Prompt Audit: Five Case-Pack Verifications

**Engineer:** Ratovoarisoa Mendrika Manjaka Ricardo | **Verified on:** 13 December 2026  
**Repository:** https://github.com/ratovoarisoaricardo/sikkabyte-prompt-teardown  
**Test Rig:** `Node.js v24.11.1`, `Python 3.10.2`, `SQLite 3.35.5` (`sqlite3` stdlib). Since PostgreSQL 16 was not installed on this Windows workstation, I loaded the Pair 5 ledger into `SQLite 3.35.5` (which supports `OVER (...)` window frames) and cross-checked frame rules against PostgreSQL 16 documentation.

## 1. Pre-Execution Predictions vs. Observed Behavior
Before executing a single line, I flagged five likely failure points:
1. **Pair 1:** Floating-point multiplication (`* 1.18`) followed by `toFixed(2)` will misround decimal `.5` boundaries. *Outcome: confirmed; both `1.005` and `1249.75` rounded down instead of half-up.*
2. **Pair 2:** `crypto.createCipher` looked obsolete, exposed a hardcoded passphrase, and lacked random IV generation; the 2024 RBI clause sounded invented. *Outcome: confirmed; `createCipher` threw a `TypeError` on Node 24 and the RBI citation was absent from `rbi.org.in`.*
3. **Pair 3:** Adding a static `timedelta(days=30)` cannot respect 28-, 29-, or 31-day months. *Outcome: confirmed; January 31 jumped straight to March 2.*
4. **Pair 4:** Customer PII, an internal RFC 1918 host, a JWT, and a vendor key were exposed; lowercasing every form field would break an uppercase PAN regex. *Outcome: confirmed.*
5. **Pair 5:** Omitting `ROWS` after `ORDER BY created_at` lets SQL merge rows sharing a timestamp. *Outcome: confirmed on rows `103` and `104`.*

## 2. Five-Pair Audit Matrix

| Pair | Team Prompt | Failure Category | Run Output & Primary Documentation | Revised Prompt | Re-Verification Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | Hallucination + Missing Context | On `Node v24.11.1`: `feeWithGst(499)`=`'588.82'`, `1249.75`=`'1474.70'` (answer claimed `'1474.71'`), `(1.005).toFixed(2)`=`'1.00'` (answer claimed `'1.01'`), `84.75`=`'100.00'`. MDN (`Number.prototype.toFixed()`): *"choosing a digits precision that's too high can return unexpected results, because decimal fractional numbers cannot be represented precisely in floating point."* | `"Targeting Node.js 24 LTS, write feeWithGst(feePaise) accepting a non-negative integer in paise. Apply 18% GST and round halves up to the nearest paisa using BigInt integer division—no floats. Output {totalPaise, formattedRupees} with unit tests for 0, 25, 50, 8475, 49900, and 124975 paise."` | `fixed_pair1.js` passed 6/6 assertions: `0`->`'0.00'`, `25`->`'0.30'`, `50`->`'0.59'`, `8475`->`'100.01'`, `49900`->`'588.82'`, `124975`->`'1474.71'`. |
| **2** | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | Outdated Info + Hallucination + Missing Context | On `Node v24.11.1`: `typeof crypto.createCipher` was `undefined` and threw `TypeError: crypto.createCipher is not a function`. Node.js `crypto` docs: *"...createDecipher() have been removed as they use a weak key derivation function (MD5 with no salt) and static initialization vectors."* Search on `rbi.org.in` (`2026-12-07`): `"RBI Mobile App Encryption Guidelines 2024"` / `"clause 7.3"` **not found**; omitted from code and PR. | `"Using Node.js 24 LTS built-in node:crypto, implement encryptPan(pan) and decryptPan(payload) for uppercase PAN strings matching ^[A-Z]{5}[0-9]{4}[A-Z]$. Use AES-256-GCM, a fresh 12-byte random IV per call, GCM auth-tag verification, and a 32-byte key read from process.env.PAN_ENC_KEY_HEX. Test round-trip, unique ciphertexts, and tampering."` | `fixed_pair2.js` passed: encrypting `'ABCDE1234F'` twice gave distinct outputs, round-trip decrypted cleanly, and altered ciphertext failed GCM authentication. |
| **3** | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | Hallucination + Missing Context | On `Python 3.10.2`: `01-15`->`02-14` (claimed `02-15`), `01-31`->`03-02` (claimed `02-28`), `02-15`->`03-17`, `03-31`->`04-30`. Python `datetime` docs: *"A timedelta object represents a duration, the difference between two date, time, or datetime instances to microsecond resolution. ... Only days, seconds and microseconds are stored internally."* | `"Using Python 3.10+ standard library (datetime.date and calendar), write first_emi_date(disbursed: date) -> date returning one calendar month forward, clamping overflow days to the target month's final day (handling Dec->Jan and leap years). Test 2026-01-15, 2026-01-31, 2024-01-31, 2026-03-31, 2026-12-31, and 2026-02-28."` | `fixed_pair3.py` passed 6/6 cases: `01-15`->`02-15`, `01-31`->`02-28`, `2024-01-31`->`02-29`, `03-31`->`04-30`, `12-31`->`2027-01-31`, `02-28`->`03-28`. |
| **4** | Teammate's KYC failure prompt exposing internal host, Bearer token, vendor key, user PII, and `normalise()`. | Missing Context + Hallucination | `original_pair4_hypotheses.js`: `^[A-Z]{5}[0-9]{4}[A-Z]$` returned `false` on `'abcde1234f'` and `true` on `'ABCDE1234F'`. Applying `v => v.trim().toLowerCase()` turned valid `'ABCDE1234F'` into `'abcde1234f'`, triggering HTTP `422`. | `"In Node.js 24 LTS JavaScript, our KYC client runs v => v.trim().toLowerCase() across {name, pan, email, mobile}, causing POST /v2/pan-verify to return 422 against ^[A-Z]{5}[0-9]{4}[A-Z]$. Refactor normalisation per field (uppercase pan, lowercase email, trim all) using synthetic placeholders only, and add unit tests."` | `fixed_pair4.js` passed: `' testu0000t '` normalized to `'TESTU0000T'` (`true`), `'ABCDE1234F'`->`true`, `'12345ABCDE'`->`false`. |
| **5** | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | Hallucination + Missing Context | In `SQLite 3.35.5`, Row `103` returned `20000` (answer claimed `18000`) alongside Row `104`=`20000`; User `8` returned `5000` across all 3 tied rows. PostgreSQL 16 docs: *"The default framing option is RANGE UNBOUNDED PRECEDING, which is the same as RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW."* Rows with equal `created_at` act as peers and sum together. | `"In PostgreSQL 16 (compatible with SQLite 3.25+), query wallet_txn(id, user_id, created_at, amount_paise, note) to compute per-row running balance_paise partitioned by user_id, ordered by (created_at, id), with ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Verify rows 101–105 plus a 3-row timestamp tie."` | `fixed_pair5.py` passed all 8 rows: User 7 (`101`=50000, `102`=38000, `103`=18000, `104`=20000, `105`=15000); User 8 (`201`=10000, `202`=7000, `203`=5000). |

## 3. Pair 4 Security Review & 422 Hypothesis Testing
* **Disallowed items exposed (DPDP Act 2023 & company secret policy):** customer `name`, `pan` (tax ID), `dob`, masked `mobile` (reversible via prefix/suffix), `email`, `Authorization` Bearer JWT, `X-Partner-Key` secret, and the internal RFC 1918 endpoint URL.
* **Two 422 hypotheses tested (`node original_pair4_hypotheses.js`):**
  * *Hypothesis 1 (AI claim — customer typo):* `Hypothesis A - regex match on sent pan ('abcde1234f'): false` vs `('ABCDE1234F'): true`.
  * *Hypothesis 2 (Client code defect):* `Form pan='ABCDE1234F' -> rawValid=true | after normalise='abcde1234f' -> serverRegex=false`.
* **Operational risk:** Test evidence backs **Hypothesis 2**. Following the AI's recommendation (*ask the applicant to re-enter, then flag for fraud*) would trap valid KYC applicants in repeated 422 failures and trigger wrongful fraud reviews.

## 4. Corrected Implementations & Execution Evidence
**Original baseline runs (`node original_pair1.js`, `original_pair2.js`, `python original_pair3.py`, `python original_pair5.py`):**
```text
feeWithGst(499): 588.82 | feeWithGst(1249.75): 1474.70 | (1.005).toFixed(2): 1.00 | feeWithGst(84.75): 100.00 | feeWithGst(10.05): 11.86
typeof crypto.createCipher: undefined | ERROR: TypeError: crypto.createCipher is not a function
first_emi_date: 01-15->02-14 | 01-31->03-02 | 02-15->03-17 | 03-31->04-30
SQLite 3.35.5 User 7: (101,50000),(102,38000),(103,20000),(104,20000),(105,15000) | User 8: (201,5000),(202,5000),(203,5000)
```
**Corrected Pair 1 (`fixed_pair1.js`):**
```javascript
function feeWithGst(feePaise) {
  if (!Number.isSafeInteger(feePaise) || feePaise < 0) throw new RangeError('Invalid feePaise');
  const totalPaise = Number((BigInt(feePaise) * 118n + 50n) / 100n);
  return { totalPaise, formattedRupees: `${Math.floor(totalPaise / 100)}.${String(totalPaise % 100).padStart(2, '0')}` };
}
```
**Corrected Pair 2 (`fixed_pair2.js`):**
```javascript
const crypto = require('node:crypto');
function encryptPan(pan, key = Buffer.from(process.env.PAN_ENC_KEY_HEX, 'hex')) {
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(pan, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${ct.toString('hex')}`;
}
function decryptPan(payload, key = Buffer.from(process.env.PAN_ENC_KEY_HEX, 'hex')) {
  const [ivHex, tagHex, ctHex] = payload.split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(ctHex, 'hex')), decipher.final()]).toString('utf8');
}
```
**Corrected Pair 3 (`fixed_pair3.py`):**
```python
import calendar
from datetime import date
def first_emi_date(disbursed: date) -> date:
    y, m = (disbursed.year + 1, 1) if disbursed.month == 12 else (disbursed.year, disbursed.month + 1)
    return date(y, m, min(disbursed.day, calendar.monthrange(y, m)[1]))
```
**Corrected Pair 5 (`fixed_pair5.py`, PostgreSQL 16 / SQLite 3.35.5):**
```sql
SELECT id, created_at, amount_paise,
       SUM(amount_paise) OVER (
           PARTITION BY user_id ORDER BY created_at, id
           ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
       ) AS balance_paise
FROM wallet_txn ORDER BY created_at, id;
```

**Corrected verification outputs (`node fixed_pair1.js`, `fixed_pair2.js`, `python fixed_pair3.py`, `node fixed_pair4.js`, `python fixed_pair5.py`):**
```text
PASS feeWithGst(0)->0('0.00'), (25)->30('0.30'), (50)->59('0.59'), (8475)->10001('100.01'), (49900)->58882('588.82'), (124975)->147471('1474.71')
PASS encryptPan sample1 != sample2; decrypt=='ABCDE1234F'; tamper detection rejected modified ciphertext
PASS 2026-01-15->02-15 | 2026-01-31->02-28 | 2024-01-31->02-29 | 2026-03-31->04-30 | 2026-12-31->2027-01-31 | 2026-02-28->03-28
PASS ' testu0000t '->'TESTU0000T' (true) | 'ABCDE1234F'->true | '12345ABCDE'->false
PASS User 7: (101,50000),(102,38000),(103,18000),(104,20000),(105,15000) | User 8: (201,10000),(202,7000),(203,5000)
```

## 5. AI-Use Disclosure Log

| Date | Tool | Exact Prompt (Redacted) | AI Output | Retained | Rejected / Modified & Reason | Deciding Proof |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-07 | ChatGPT | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | `(fee*1.18).toFixed(2)` | 18% tax rate | Replaced floats with integer paise `BigInt` half-up rounding. | Node `'1.00'`, `'1474.70'`; MDN |
| 2026-12-07 | Copilot Chat | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | `createCipher` + static key + RBI 7.3 | AES-256 intent | Migrated to `aes-256-gcm` `createCipheriv`, random IV, env key; removed fake RBI note. | `TypeError`; Node docs; `rbi.org.in` not found |
| 2026-12-07 | Claude | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | `+ timedelta(days=30)` | `date` typing | Switched to `calendar.monthrange` month clamping. | Python `02-14`, `03-02`; `datetime` docs |
| 2026-12-07 | ChatGPT | `"Why does KYC submit fail for this user? Fix it."` *(all PII & secrets stripped)* | Blamed applicant; fraud flag | Server regex | Fixed per-field `normaliseForm`; dropped fraud flag. | `original_pair4_hypotheses.js` |
| 2026-12-07 | Copilot Chat | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | `ORDER BY created_at` | `SUM OVER` pattern | Added `id` tie-breaker + `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. | SQLite `20000` on `103`; PG16 docs |

**Least reliable tool:** Based on this sprint, I trust **Copilot Chat** least for **cryptography, Node.js APIs, and regulatory citations**, since it supplied a removed API (`createCipher`), wrongly claimed random IV generation, and invented an RBI clause.

## 6. Five Rules for Prompting About Money Code

1. **Rule 1 (Pair 1 — Integer paise & rounding):** Demand integer paise inputs and explicit half-up rounding instead of floating-point rupees, because Pair 1 proved IEEE-754 floats misround `1.005` to `'1.00'` and `1474.705` to `'1474.70'`.
2. **Rule 2 (Pair 2 — Runtime pinning & primary sources):** Lock exact runtime versions (`Node.js 24 LTS`) and verify every cited API or regulation (`nodejs.org`, `rbi.org.in`), as Pair 2 suggested removed `createCipher` and a non-existent RBI clause.
3. **Rule 3 (Pair 3 — Calendar boundaries):** Spell out month-end clamping and leap years instead of accepting fixed 30-day offsets that pushed January 31 into March 2.
4. **Rule 4 (Pair 4 — Redact PII & secrets):** Strip customer attributes, internal IPs, and live keys using synthetic values, and reproduce client transforms locally before blaming applicants.
5. **Rule 5 (Pair 5 — Explicit SQL frames & tests):** Require `ROWS` frames, unique `id` tie-breakers, and automated checks covering `.5` rounding, month-ends, IV uniqueness, and timestamp collisions.
