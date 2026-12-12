# Sprint 1: Prompt Teardown — Five Fintech Prompts

**Name:** Ratovoarisoa Mendrika Manjaka Ricardo  
**Date:** 12 December 2026  
**Local setup:** Node.js `v24.11.1`, Python `3.10.2`, SQLite `3.35.5` (via Python's built-in `sqlite3`). I did not have PostgreSQL 16 installed locally, so for Pair 5 I loaded the table into SQLite `3.35.5` (which supports SQL window functions) and checked the behavior against the PostgreSQL 16 documentation.

---

## 1. My First Guesses (Before Running Anything)

Before running any code, here is what looked suspicious in each pair:

1. **Pair 1 (GST fee):** Multiplying by `1.18` in JavaScript floats and calling `.toFixed(2)` will probably round `.5` cases wrong because of binary floating-point representation.
2. **Pair 2 (PAN encryption):** `crypto.createCipher` looks outdated, the key is hardcoded in plain text, and I doubted it creates a random IV. The RBI 2024 clause also looked too specific to be real.
3. **Pair 3 (First EMI date):** Adding a flat `timedelta(days=30)` will drift on months with 31 days or 28/29 days, so `2026-01-31 + 30 days` should spill into March, not `2026-02-28`.
4. **Pair 4 (KYC 422):** The teammate pasted real customer PII, an internal IP, a JWT, and a live partner key into ChatGPT. For the 422 error, `normalise()` calls `.toLowerCase()` on every field, which would break an uppercase PAN regex.
5. **Pair 5 (Wallet balance):** With `ORDER BY created_at` and no frame clause, SQL probably treats rows `103` and `104` (same timestamp) as ties instead of computing row-by-row balances.

Comparing with what I actually found: all five guesses held up, and Pair 2 was even worse than expected because `crypto.createCipher` does not even exist anymore in Node 24 (`TypeError`).

---

## 2. Five-Row Teardown Table

| Pair | Original Prompt | Problem Type | Evidence (Run Output & Docs) | Rewritten Prompt | Verified Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | **Hallucination + Missing Context** | On Node `v24.11.1`, `feeWithGst(1249.75)` returned `'1474.70'` (not `'1474.71'`) and `(1.005).toFixed(2)` returned `'1.00'` (not `'1.01'`). MDN (`Number.prototype.toFixed()`): *"choosing a digits precision that's too high can return unexpected results, because decimal fractional numbers cannot be represented precisely in floating point."* | `"Node.js 24 LTS JavaScript: write feeWithGst(feePaise) taking a non-negative integer in paise, adding 18% GST rounded half-up to the nearest paisa using exact BigInt/integer math (no floats). Return { totalPaise, formattedRupees }. Add tests for 0, 25, 50, 8475, 49900, and 124975 paise."` | `fixed_pair1.js` passed all 6 tests (`124975` -> `147471` paise / `'1474.71'`, `8475` -> `10001` / `'100.01'`, `25` -> `30` / `'0.30'`). |
| **2** | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | **Outdated Info + Hallucination + Missing Context** | On Node `v24.11.1`, `original_pair2.js` threw `TypeError: crypto.createCipher is not a function` (`typeof crypto.createCipher` is `undefined`). Node `crypto` docs: *"...createDecipher() have been removed as they use a weak key derivation function (MD5 with no salt) and static initialization vectors."* Searched `rbi.org.in` on `2026-12-07`: `"RBI Mobile App Encryption Guidelines 2024"` / `"clause 7.3"` **not found** (dropped from code and PR). | `"Node.js 24 LTS (node:crypto): write encryptPan(pan) and decryptPan(payload) for uppercase PANs (^[A-Z]{5}[0-9]{4}[A-Z]$) using AES-256-GCM, a fresh 12-byte random IV per call, auth-tag checks, and a 32-byte key from process.env.PAN_ENC_KEY_HEX. Include round-trip, distinct-ciphertext, and tamper tests."` | `fixed_pair2.js` passed: two encryptions of `'ABCDE1234F'` gave different outputs, round-trip decrypted cleanly, and tampered ciphertext failed GCM auth. |
| **3** | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | **Hallucination + Missing Context** | On Python `3.10.2`, `date(2026, 1, 15)` returned `2026-02-14` (claimed `2026-02-15`) and `date(2026, 1, 31)` returned `2026-03-02` (claimed `2026-02-28`). Python `datetime` docs: *"A timedelta object represents a duration, the difference between two date, time, or datetime instances to microsecond resolution. ... Only days, seconds and microseconds are stored internally."* | `"Python 3.10+ stdlib (datetime.date, calendar): write first_emi_date(disbursed: date) -> date returning one calendar month later, clamping to the target month's last day (handling Dec->Jan and leap years). Include tests for 2026-01-15, 2026-01-31, 2024-01-31, 2026-03-31, and 2026-12-31."` | `fixed_pair3.py` passed all 6 tests (`2026-01-15 -> 2026-02-15`, `2026-01-31 -> 2026-02-28`, `2024-01-31 -> 2024-02-29`, `2026-12-31 -> 2027-01-31`). |
| **4** | Teammate's KYC debug prompt containing internal IP, Bearer JWT, partner key, customer PII, and client `normalise()`. | **Missing Context + Hallucination** | In `original_pair4_hypotheses.js`, `^[A-Z]{5}[0-9]{4}[A-Z]$` returns `false` on `'abcde1234f'` and `true` on `'ABCDE1234F'`. Running `normalise = v => v.trim().toLowerCase()` on a valid `'ABCDE1234F'` turns it into `'abcde1234f'`, causing the 422. | `"Node.js 24 LTS / ES2023 JS: our KYC form runs v => v.trim().toLowerCase() on { name, pan, email, mobile }, so POST /v2/pan-verify returns 422 on ^[A-Z]{5}[0-9]{4}[A-Z]$. Fix normalisation per field (uppercase pan, lowercase email, trim all) with synthetic placeholders only, and write unit tests."` | `fixed_pair4.js` passed: `' testu0000t '` normalized to `'TESTU0000T'` (`regex: true`); invalid `'12345ABCDE'` returned `false`. |
| **5** | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | **Hallucination + Missing Context** | In SQLite `3.35.5`, Row `103` returned `20000` (not `18000`) and Row `104` also returned `20000`. PostgreSQL 16 docs: *"The default framing option is RANGE UNBOUNDED PRECEDING, which is the same as RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW."* Equal `created_at` timestamps are peers and get summed together. | `"PostgreSQL 16 (SQLite 3.25+ compatible): on wallet_txn(id, user_id, created_at, amount_paise, note), return each row's strict running balance_paise per user_id ordered by (created_at, id) using ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Test rows 101–105 and a 3-way timestamp tie."` | `fixed_pair5.py` passed: Row `103` = `18000`, Row `104` = `20000`, Row `105` = `15000`; user `8` tie returned `10000, 7000, 5000`. |

---

## 3. Pair 4: What Should Not Have Been Sent & Testing the 422

**Sensitive data and credentials leaked in the prompt (violating DPDP Act 2023 & team rules):**
* Customer `name`, `dob`, and `email` (personal data identifying a real user).
* Customer `pan` (tax ID, high risk for identity/financial misuse).
* Partially masked `mobile` (still counts as PII because partial digits can be reversed).
* `Authorization` Bearer JWT and `X-Partner-Key` (live credentials exposing backend/vendor access).
* Internal RFC 1918 IP and port (`POST` URL, exposing internal network layout).

**Testing two hypotheses for the 422:**
* **Hypothesis A (AI's claim — customer typo):** Testing `^[A-Z]{5}[0-9]{4}[A-Z]$` on `'abcde1234f'` returns `false`, while `'ABCDE1234F'` returns `true`.
* **Hypothesis B (Client bug):** Running `normalise = v => v.trim().toLowerCase()` on a valid form (`pan: "ABCDE1234F"`) turns it into `'abcde1234f'`, which fails the server regex (`false`).
* **Result:** Evidence supports **Hypothesis B**. Following the AI's advice (*ask the user to re-enter it, then flag for fraud*) would lock out real KYC users in a loop and trigger false fraud alerts.

---

## 4. Original vs. Fixed Code & Terminal Output

I ran the original AI snippets first (`node original_pair1.js`, `node original_pair2.js`, `python original_pair3.py`, `node original_pair4_hypotheses.js`, `python original_pair5.py`):
```text
Pair 1 claimed: 499->'588.82', 1249.75->'1474.71', (1.005).toFixed(2)->'1.01'
Pair 1 actual : 499->'588.82', 1249.75->'1474.70', (1.005).toFixed(2)->'1.00', 84.75->'100.00'
Pair 2 claimed: createCipher current API with random IV | actual: TypeError: crypto.createCipher is not a function
Pair 3 claimed: 2026-01-15->2026-02-15, 2026-01-31->2026-02-28
Pair 3 actual : 2026-01-15->2026-02-14, 2026-01-31->2026-03-02, 2026-02-15->2026-03-17
Pair 5 claimed: Row 103 balance_paise = 18000 | actual (SQLite 3.35.5): Row 103 = 20000, Row 104 = 20000
```

**Fixed Pair 1 (`fixed_pair1.js`):**
```javascript
function feeWithGst(feePaise) {
  if (!Number.isSafeInteger(feePaise) || feePaise < 0) throw new RangeError('Invalid feePaise');
  const totalPaise = Number((BigInt(feePaise) * 118n + 50n) / 100n);
  return { totalPaise, formattedRupees: `${Math.floor(totalPaise / 100)}.${String(totalPaise % 100).padStart(2, '0')}` };
}
```

**Fixed Pair 2 (`fixed_pair2.js`):**
```javascript
const crypto = require('node:crypto');
function encryptPan(pan, key = Buffer.from(process.env.PAN_ENC_KEY_HEX, 'hex')) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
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

**Fixed Pair 3 (`fixed_pair3.py`):**
```python
import calendar
from datetime import date

def first_emi_date(disbursed: date) -> date:
    year = disbursed.year + (1 if disbursed.month == 12 else 0)
    month = 1 if disbursed.month == 12 else disbursed.month + 1
    return date(year, month, min(disbursed.day, calendar.monthrange(year, month)[1]))
```

**Fixed Pair 5 (`fixed_pair5.py`, PostgreSQL 16 / SQLite 3.35.5):**
```sql
SELECT id, created_at, amount_paise,
       SUM(amount_paise) OVER (
           PARTITION BY user_id ORDER BY created_at, id
           ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
       ) AS balance_paise
FROM wallet_txn ORDER BY created_at, id;
```

**Commands & output after fixing (`node fixed_pair1.js`, `fixed_pair2.js`, `python fixed_pair3.py`, `node fixed_pair4.js`, `python fixed_pair5.py`):**
```text
PASS feeWithGst(0->0.00), (25->0.30), (50->0.59), (8475->100.01), (49900->588.82), (124975->1474.71)
PASS encryptPan sample 1 != sample 2; round-trip decrypt: ABCDE1234F; tamper detection rejected modified ciphertext
PASS 2026-01-15->02-15 | 2026-01-31->02-28 | 2024-01-31->02-29 | 2026-03-31->04-30 | 2026-12-31->2027-01-31
PASS lowercase/spaced PAN normalized to TESTU0000T -> regex: true | invalid 12345ABCDE -> false
PASS User 7: (101,50000), (102,38000), (103,18000), (104,20000), (105,15000) | User 8 tie: (201,10000), (202,7000), (203,5000)
```

---

## 5. AI-Use Disclosure Log

| Date | Tool | Exact Sanitized Prompt | Output Summary | Kept | Changed / Rejected & Why | Deciding Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-07 | ChatGPT | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | `(fee * 1.18).toFixed(2)` claiming half-up rounding. | 18% GST multiplier. | Rejected float math & `toFixed`; switched to integer paise `BigInt` half-up math. | Node `v24.11.1` gave `'1.00'` and `'1474.70'`; MDN docs. |
| 2026-12-07 | Copilot Chat | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | `crypto.createCipher` + hardcoded key + RBI 2024 clause 7.3. | AES-256 goal. | Rejected removed API, hardcoded key & fake RBI citation; used `aes-256-gcm` `createCipheriv` + random IV + env key. | Node `TypeError`; Node `crypto` docs; `rbi.org.in` (`not found`). |
| 2026-12-07 | Claude | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | `disbursed + timedelta(days=30)`. | `date` type hint. | Rejected fixed 30-day offset; used `calendar.monthrange` clamping. | Python `3.10.2` output (`02-14`, `03-02`); `datetime` docs. |
| 2026-12-07 | ChatGPT | `"Why does KYC submit fail for this user? Fix it."` *(all PII, IP, JWT & partner key removed)* | Blamed user input; suggested fraud review. | Server regex `^[A-Z]{5}[0-9]{4}[A-Z]$`. | Rejected fraud advice & raw PII prompt; fixed per-field `normaliseForm`. | `original_pair4_hypotheses.js` showed `.toLowerCase()` broke valid PANs. |
| 2026-12-07 | Copilot Chat | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | `SUM(...) OVER (PARTITION BY user_id ORDER BY created_at)`. | `SUM OVER` structure. | Rejected implicit `RANGE` frame; added `id` tie-breaker + `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. | SQLite `3.35.5` returned `20000` on Row `103`; PG16 docs. |

**Tool I trust least:** Based on this week, I trust **Copilot Chat** least for **cryptography, Node.js API currency, and regulatory citations**, because it gave a removed API (`createCipher`), claimed a random IV it does not use, and cited an RBI guideline clause that does not exist.

---

## 6. Five Rules for Prompting About Money Code

1. **Specify exact integer units and rounding rules:** Always require integer paise inputs and explicit half-up rounding instead of floating-point rupees, because IEEE-754 floats silently misround `.5` values like `1.005` and `1474.705`.
2. **Pin runtime versions and verify cited rules:** State exact runtime versions (`Node.js 24 LTS`, `PostgreSQL 16`) in every prompt, and check every API or regulatory citation against primary documentation (`nodejs.org`, `rbi.org.in`) before shipping.
3. **Define calendar edge cases explicitly:** Spell out month-end clamping, leap years, and year rollovers instead of letting an assistant approximate months with 30 days.
4. **Never paste PII, internal IPs, or secrets:** Strip names, PANs, DOBs, phone numbers, emails, tokens, and partner keys with synthetic placeholders, and test client normalization before blaming users.
5. **Require deterministic tie-breakers and boundary tests:** Ask for explicit `ROWS` frames, unique `id` ordering keys, and unit tests covering `.5` rounding, month-ends, IV uniqueness, and same-timestamp ties.
