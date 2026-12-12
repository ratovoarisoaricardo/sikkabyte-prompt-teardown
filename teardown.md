# Sprint 1: Fintech Prompt Audit (`teardown.md`)

**Author:** Ratovoarisoa Mendrika Manjaka Ricardo | **Repo:** https://github.com/ratovoarisoaricardo/sikkabyte-prompt-teardown  
**Env:** `Node v24.11.1`, `Python 3.10.2`, `SQLite 3.35.5` (`sqlite3`). PostgreSQL 16 unavailable locally; Pair 5 ran in `SQLite 3.35.5` (supports window functions) while checking PostgreSQL 16 docs.

## 1. Initial Guesses vs. Outcomes
Before running code: **P1** float `* 1.18` + `toFixed(2)` will misround `.5` values (*confirmed*); **P2** `createCipher` is deprecated, static-key, no random IV, RBI clause looks fake (*confirmed + `TypeError` in Node 24; RBI not found*); **P3** `timedelta(days=30)` drifts on 31/28-day months (*confirmed: Jan 31->Mar 2*); **P4** PII/IP/JWT/key leaked + `.toLowerCase()` broke PAN regex (*confirmed*); **P5** missing `ROWS` merges timestamp ties `103`/`104` (*confirmed*).

## 2. Five-Row Teardown Table

| Pair | Original Prompt | Problem Type | Evidence (Run Output & Primary Docs) | Rewritten Prompt | Verified Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | Hallucination + Missing Context | Node `v24.11.1`: `499`->`'588.82'`, `1249.75`->`'1474.70'` (claimed `'1474.71'`), `(1.005).toFixed(2)`->`'1.00'` (claimed `'1.01'`), `84.75`->`'100.00'`. MDN `toFixed()`: *"choosing a digits precision that's too high can return unexpected results, because decimal fractional numbers cannot be represented precisely in floating point."* | `"Node.js 24 LTS JS: feeWithGst(feePaise) takes integer paise>=0, adds 18% GST half-up via BigInt (no floats), returns {totalPaise, formattedRupees}. Test 0, 25, 50, 8475, 49900, 124975."` | `fixed_pair1.js` 6/6 pass: `0`->`'0.00'`, `25`->`'0.30'`, `50`->`'0.59'`, `8475`->`'100.01'`, `49900`->`'588.82'`, `124975`->`'1474.71'`. |
| **2** | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | Outdated Info + Hallucination + Missing Context | Node `v24.11.1`: `TypeError: crypto.createCipher is not a function`. Node docs: *"...createDecipher() have been removed as they use a weak key derivation function (MD5 with no salt) and static initialization vectors."* `rbi.org.in` (`2026-12-07`): `"RBI Mobile App Encryption Guidelines 2024"` / `"clause 7.3"` **not found** (dropped from code/PR). | `"Node.js 24 LTS (node:crypto): encryptPan(pan) & decryptPan(payload) for ^[A-Z]{5}[0-9]{4}[A-Z]$ using AES-256-GCM, 12B random IV, auth tag, key in process.env.PAN_ENC_KEY_HEX. Test round-trip, unique ciphertexts, tampering."` | `fixed_pair2.js` pass: 2 ciphertexts differed, decrypted `'ABCDE1234F'`, tampered ciphertext failed GCM auth. |
| **3** | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | Hallucination + Missing Context | Python `3.10.2`: `01-15`->`02-14` (claimed `02-15`), `01-31`->`03-02` (claimed `02-28`), `02-15`->`03-17`, `03-31`->`04-30`. Python `datetime` docs: *"A timedelta object represents a duration, the difference between two date, time, or datetime instances to microsecond resolution. ... Only days, seconds and microseconds are stored internally."* | `"Python 3.10+ (date, calendar): first_emi_date(disbursed: date)->date adds 1 calendar month, clamping to month-end (Dec->Jan, leap years). Test 2026-01-15, 2026-01-31, 2024-01-31, 2026-03-31, 2026-12-31, 2026-02-28."` | `fixed_pair3.py` 6/6 pass: `01-15`->`02-15`, `01-31`->`02-28`, `2024-01-31`->`02-29`, `03-31`->`04-30`, `12-31`->`2027-01-31`, `02-28`->`03-28`. |
| **4** | KYC debug prompt leaking IP, JWT, partner key, PII, `normalise()`. | Missing Context + Hallucination | `original_pair4_hypotheses.js`: `^[A-Z]{5}[0-9]{4}[A-Z]$` fails `'abcde1234f'` (`false`), passes `'ABCDE1234F'` (`true`). `.toLowerCase()` broke valid PANs (`422`). | `"Node.js 24 LTS JS: KYC form runs v=>v.trim().toLowerCase() on {name,pan,email,mobile}, failing POST /v2/pan-verify (422) on ^[A-Z]{5}[0-9]{4}[A-Z]$. Fix per-field (uppercase pan, lowercase email, trim all) with synthetic data + tests."` | `fixed_pair4.js` pass: `' testu0000t '`->`'TESTU0000T'` (`true`), `'ABCDE1234F'`->`true`, `'12345ABCDE'`->`false`. |
| **5** | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | Hallucination + Missing Context | SQLite `3.35.5`: Row `103`=`20000` (claimed `18000`), `104`=`20000`; User 8 tie=`5000` x3. PG16 docs: *"The default framing option is RANGE UNBOUNDED PRECEDING, which is the same as RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW."* Peer timestamps sum together. | `"PostgreSQL 16 (SQLite 3.25+): query wallet_txn(id,user_id,created_at,amount_paise,note) for per-row balance_paise per user_id ordered by (created_at,id) with ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Test rows 101–105 + 3-way tie."` | `fixed_pair5.py` 8/8 pass: User 7 (`101`=50000,`102`=38000,`103`=18000,`104`=20000,`105`=15000); User 8 (`201`=10000,`202`=7000,`203`=5000). |

## 3. Pair 4 Security Audit & 422 Hypotheses
* **Leaked items (DPDP Act 2023 & secret rules):** `name`, `pan` (tax ID), `dob`, masked `mobile` (reversible PII), `email`, Bearer JWT, `X-Partner-Key`, internal RFC 1918 IP/port.
* **Hypotheses (`node original_pair4_hypotheses.js`):** H1 (user typo): `regex on 'abcde1234f': false` vs `'ABCDE1234F': true`. H2 (client bug): `Form pan='ABCDE1234F' -> rawValid=true | after normalise='abcde1234f' -> serverRegex=false`.
* **Impact:** H2 proven; AI's fraud-flag advice would block honest KYC users and create false fraud reviews.

## 4. Corrected Code & Runs (`fixed_pair1.js`..`fixed_pair5.py`, all exit `0`)
* **P1:** `totalPaise = Number((BigInt(feePaise) * 118n + 50n) / 100n)` -> `'0.00'..'1474.71'`
* **P2:** `crypto.createCipheriv('aes-256-gcm', key, crypto.randomBytes(12))` + `getAuthTag()` + `PAN_ENC_KEY_HEX`
* **P3:** `date(y, m, min(disbursed.day, calendar.monthrange(y, m)[1]))`
* **P5:** `SUM(amount_paise) OVER (PARTITION BY user_id ORDER BY created_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)`

## 5. AI-Use Disclosure Log

| Date | Tool | Sanitized Prompt | Output | Kept | Changed / Rejected | Proof |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 12-07 | ChatGPT | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | `(fee*1.18).toFixed(2)` | 18% rate | Integer paise `BigInt` half-up | Node `'1.00'`,`'1474.70'`; MDN |
| 12-07 | Copilot | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | `createCipher` + static key + RBI 7.3 | AES-256 | `aes-256-gcm` `createCipheriv`, random IV, env key; dropped fake RBI | `TypeError`; Node docs; `rbi.org.in` not found |
| 12-07 | Claude | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | `+ timedelta(days=30)` | `date` hint | `calendar.monthrange` clamping | Python `02-14`,`03-02`; `datetime` docs |
| 12-07 | ChatGPT | `"Why does KYC submit fail for this user? Fix it."` *(PII/keys stripped)* | Blamed user; fraud flag | PAN regex | Per-field `normaliseForm`; dropped fraud flag | `original_pair4_hypotheses.js` |
| 12-07 | Copilot | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | `ORDER BY created_at` | `SUM OVER` | Added `id` + `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` | SQLite `20000` on `103`; PG16 docs |

**Least trusted tool:** **Copilot Chat** for **crypto, Node.js APIs, and regulations** (removed `createCipher`, false IV claim, fake RBI clause).

## 6. Five Rules for Prompting About Money Code
1. **Rule 1 (P1):** Mandate integer paise and half-up rounding, not floats, since IEEE-754 misrounded `1.005` (`'1.00'`) and `1474.705` (`'1474.70'`).
2. **Rule 2 (P2):** Pin runtime versions (`Node.js 24 LTS`) and verify cited APIs/rules at primary sources (`nodejs.org`, `rbi.org.in`).
3. **Rule 3 (P3):** Specify calendar month-end clamping and leap years instead of 30-day deltas that turned Jan 31 into Mar 2.
4. **Rule 4 (P4):** Never pass PII, internal IPs, or live keys; use synthetic data and test client code before blaming users.
5. **Rule 5 (P5):** Require `ROWS` frames, `id` tie-breakers, and boundary tests for `.5` rounding, month-ends, IV uniqueness, and timestamp ties.
