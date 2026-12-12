# Sprint 1: Prompt Teardown — Five Fintech Prompts

**Author:** Ratovoarisoa Mendrika Manjaka Ricardo | **Date:** 12 Dec 2026 | **Repo:** https://github.com/ratovoarisoaricardo/sikkabyte-prompt-teardown  
**Setup:** Node.js `v24.11.1`, Python `3.10.2`, SQLite `3.35.5` (`sqlite3`). PostgreSQL 16 was unavailable locally, so Pair 5 ran in SQLite `3.35.5` (supports window functions) while checking PostgreSQL 16 docs.

## 1. First Guesses vs. Verified Reality
1. **Pair 1:** Float `* 1.18` + `toFixed(2)` misrounds `.5` boundaries. *(Confirmed: `(1.005).toFixed(2)` gave `'1.00'` and `1249.75` gave `'1474.70'`.)*
2. **Pair 2:** `createCipher` is deprecated, has no random IV, hardcodes the key, and the RBI clause looks fake. *(Confirmed + crashes with `TypeError` in Node 24; RBI clause not found.)*
3. **Pair 3:** `timedelta(days=30)` drifts on 31/28-day months. *(Confirmed: `01-15`->`02-14`, `01-31`->`03-02`.)*
4. **Pair 4:** PII, internal IP, JWT, and live key leaked; `.toLowerCase()` broke PAN validation. *(Confirmed.)*
5. **Pair 5:** `ORDER BY created_at` without `ROWS` merges same-timestamp rows `103` and `104`. *(Confirmed.)*

## 2. Five-Row Prompt Teardown Table

| Pair | Original Prompt | Problem Type | Evidence (Output & Docs) | Rewritten Prompt | Verified Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | **Hallucination + Missing Context** | Node `v24.11.1`: `499`->`'588.82'`, `1249.75`->`'1474.70'` (claimed `'1474.71'`), `(1.005).toFixed(2)`->`'1.00'` (claimed `'1.01'`), `84.75`->`'100.00'`. MDN `toFixed()`: *"choosing a digits precision that's too high can return unexpected results, because decimal fractional numbers cannot be represented precisely in floating point."* | `"Node.js 24 LTS JS: write feeWithGst(feePaise) taking non-negative integer paise, adding 18% GST rounded half-up to nearest paisa via BigInt math (no floats). Return { totalPaise, formattedRupees }. Test 0, 25, 50, 8475, 49900, 124975 paise."` | `fixed_pair1.js` passed all 6: `0`->`'0.00'`, `25`->`'0.30'`, `50`->`'0.59'`, `8475`->`'100.01'`, `49900`->`'588.82'`, `124975`->`'1474.71'`. |
| **2** | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | **Outdated Info + Hallucination + Missing Context** | Node `v24.11.1`: `TypeError: crypto.createCipher is not a function`. Node `crypto` docs: *"...createDecipher() have been removed as they use a weak key derivation function (MD5 with no salt) and static initialization vectors."* `rbi.org.in` (`2026-12-07`): `"RBI Mobile App Encryption Guidelines 2024"` / `"clause 7.3"` **not found** (kept out of code/PR). | `"Node.js 24 LTS (node:crypto): write encryptPan(pan) and decryptPan(payload) for ^[A-Z]{5}[0-9]{4}[A-Z]$ using AES-256-GCM, 12-byte random IV, auth tag, and 32-byte key from process.env.PAN_ENC_KEY_HEX. Test round-trip, distinct ciphertexts, and tampering."` | `fixed_pair2.js` passed: 2 encryptions of `'ABCDE1234F'` differed, decrypt recovered `'ABCDE1234F'`, tampered ciphertext failed GCM auth. |
| **3** | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | **Hallucination + Missing Context** | Python `3.10.2`: `01-15`->`02-14`, `01-31`->`03-02`, `02-15`->`03-17`, `03-31`->`04-30`. Python `datetime` docs: *"A timedelta object represents a duration, the difference between two date, time, or datetime instances to microsecond resolution. ... Only days, seconds and microseconds are stored internally."* | `"Python 3.10+ stdlib (datetime.date, calendar): write first_emi_date(disbursed: date) -> date returning one calendar month later, clamping to month-end (Dec->Jan and leap years). Test 2026-01-15, 2026-01-31, 2024-01-31, 2026-03-31, 2026-12-31, 2026-02-28."` | `fixed_pair3.py` passed all 6: `2026-01-15`->`02-15`, `2026-01-31`->`02-28`, `2024-01-31`->`02-29`, `2026-03-31`->`04-30`, `2026-12-31`->`2027-01-31`, `2026-02-28`->`03-28`. |
| **4** | KYC debug prompt leaking internal IP, Bearer JWT, partner key, customer PII, and `normalise()`. | **Missing Context + Hallucination** | `original_pair4_hypotheses.js`: `^[A-Z]{5}[0-9]{4}[A-Z]$` fails `'abcde1234f'` (`false`), passes `'ABCDE1234F'` (`true`). Client `normalise()` lowercases valid `'ABCDE1234F'` -> `'abcde1234f'` (`false`), triggering `422`. | `"Node.js 24 LTS JS: KYC form runs v => v.trim().toLowerCase() on { name, pan, email, mobile }, causing POST /v2/pan-verify 422 on ^[A-Z]{5}[0-9]{4}[A-Z]$. Fix per-field normalisation (uppercase pan, lowercase email, trim all) with synthetic placeholders only, plus tests."` | `fixed_pair4.js` passed: `' testu0000t '`->`'TESTU0000T'` (`true`), `'ABCDE1234F'`->`true`, `'12345ABCDE'`->`false`. |
| **5** | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | **Hallucination + Missing Context** | SQLite `3.35.5`: Row `103`=`20000` (claimed `18000`), Row `104`=`20000`; user `8` 3-way tie=`5000` on all 3 rows. PostgreSQL 16 docs: *"The default framing option is RANGE UNBOUNDED PRECEDING, which is the same as RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW."* Equal timestamps sum as peers. | `"PostgreSQL 16 (SQLite 3.25+ compatible): on wallet_txn(id, user_id, created_at, amount_paise, note), compute per-row balance_paise per user_id ordered by (created_at, id) using ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Test rows 101–105 and a 3-way tie."` | `fixed_pair5.py` passed all 8 rows: User 7 (`101`=`50000`, `102`=`38000`, `103`=`18000`, `104`=`20000`, `105`=`15000`); User 8 (`201`=`10000`, `202`=`7000`, `203`=`5000`). |

## 3. Pair 4 Deep-Dive: Leaked Credentials & 422 Hypotheses
* **Leaked items (violating DPDP Act 2023 & company rules):** customer `name`, `pan` (tax ID), `dob`, partially masked `mobile` (reversible PII), `email`, `Authorization` Bearer JWT, `X-Partner-Key` vendor secret, and internal RFC 1918 IP/port.
* **Hypotheses tested (`node original_pair4_hypotheses.js`):**
  * *Hypothesis A (AI claim — user typo):* `Hypothesis A - regex match on sent pan ('abcde1234f'): false` vs `('ABCDE1234F'): true`.
  * *Hypothesis B (Client bug):* `Form pan='ABCDE1234F' -> rawValid=true | after normalise='abcde1234f' -> serverRegex=false`.
* **Customer impact:** Evidence confirms **Hypothesis B**. The AI's advice (*ask to re-enter and flag for fraud*) would block legitimate KYC users and create false fraud alerts.

## 4. Original Output vs. Corrected Code & Runs
**Original outputs (`node original_pair1.js`, `original_pair2.js`, `python original_pair3.py`, `python original_pair5.py`):**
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
**Corrected runs (`node fixed_pair1.js`, `fixed_pair2.js`, `python fixed_pair3.py`, `node fixed_pair4.js`, `python fixed_pair5.py`):**
```text
PASS feeWithGst(0)->0('0.00'), (25)->30('0.30'), (50)->59('0.59'), (8475)->10001('100.01'), (49900)->58882('588.82'), (124975)->147471('1474.71')
PASS encryptPan sample1 != sample2; decrypt=='ABCDE1234F'; tamper detection rejected modified ciphertext
PASS 2026-01-15->02-15 | 2026-01-31->02-28 | 2024-01-31->02-29 | 2026-03-31->04-30 | 2026-12-31->2027-01-31 | 2026-02-28->03-28
PASS ' testu0000t '->'TESTU0000T' (true) | 'ABCDE1234F'->true | '12345ABCDE'->false
PASS User 7: (101,50000),(102,38000),(103,18000),(104,20000),(105,15000) | User 8: (201,10000),(202,7000),(203,5000)
```

## 5. AI-Use Disclosure Log

| Date | Tool | Exact Sanitized Prompt | Output Summary | Kept | Changed / Rejected & Why | Deciding Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-07 | ChatGPT | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | `(fee * 1.18).toFixed(2)` claiming half-up rounding. | 18% GST rate. | Replaced floats with integer paise `BigInt` half-up math. | Node `v24.11.1` gave `'1.00'` & `'1474.70'`; MDN docs. |
| 2026-12-07 | Copilot Chat | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | `createCipher` + hardcoded key + RBI 2024 clause 7.3. | AES-256 goal. | Used `aes-256-gcm` `createCipheriv`, random IV, env key; dropped fake RBI citation. | Node `TypeError`; Node `crypto` docs; `rbi.org.in` (`not found`). |
| 2026-12-07 | Claude | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | `disbursed + timedelta(days=30)`. | `date` type hint. | Replaced 30-day delta with `calendar.monthrange` clamping. | Python `3.10.2` (`02-14`, `03-02`); `datetime` docs. |
| 2026-12-07 | ChatGPT | `"Why does KYC submit fail for this user? Fix it."` *(all PII/secrets removed)* | Blamed user PAN; advised fraud flag. | Server regex. | Fixed field-aware `normaliseForm`; rejected fraud flag. | `original_pair4_hypotheses.js` proved `.toLowerCase()` failed valid PANs. |
| 2026-12-07 | Copilot Chat | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | `SUM(...) OVER (PARTITION BY user_id ORDER BY created_at)`. | `SUM OVER` pattern. | Added `id` tie-breaker + `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. | SQLite `3.35.5` returned `20000` on Row `103`; PG16 docs. |

**Least-trusted tool:** I trust **Copilot Chat** least for **cryptography, Node.js APIs, and regulatory citations**, because it gave a removed API (`createCipher`), claimed a random IV it never used, and cited a non-existent RBI guideline clause.

## 6. Five Rules for Prompting About Money Code

1. **Rule 1 (Pair 1 — Integer units & rounding):** Always specify integer paise inputs and explicit half-up rounding instead of float rupees, because Pair 1 proved IEEE-754 floats misround `1.005` to `'1.00'` and `1474.705` to `'1474.70'`.
2. **Rule 2 (Pair 2 — Runtime versions & primary docs):** Pin exact runtime versions (`Node.js 24 LTS`) and verify every cited API or regulation (`nodejs.org`, `rbi.org.in`) before trusting it, because Pair 2 returned a removed `createCipher` API and a fabricated RBI clause.
3. **Rule 3 (Pair 3 — Explicit calendar rules):** Define month-end clamping, leap years, and year rollovers instead of allowing fixed 30-day deltas that shifted Jan 31 into March 2.
4. **Rule 4 (Pair 4 — Zero PII or secrets):** Never pass customer PII, internal IPs, or live keys into prompts; redact with synthetic placeholders and test client transforms before blaming users.
5. **Rule 5 (Pair 5 — Deterministic frames & boundary tests):** Require `ROWS` window frames, unique `id` tie-breakers, and executable boundary tests covering `.5` rounding, month-ends, IV uniqueness, and same-timestamp ties.
