# Sprint 1: Prompt Teardown — Five Fintech Prompts

**Author:** Ratovoarisoa Mendrika Manjaka Ricardo | **Timestamp:** 2026-12-13 00:42 IST (before Sun 13 Dec 22:15 deadline)  
**Repo:** https://github.com/ratovoarisoaricardo/sikkabyte-prompt-teardown  
**Env:** Node.js `v24.11.1`, Python `3.10.2`, SQLite `3.35.5` (`sqlite3`). PostgreSQL 16 was unavailable locally, so Pair 5 ran in SQLite `3.35.5` (supports window functions) while checking PostgreSQL 16 docs.

## 1. Initial Guesses (Pre-Run) vs. Findings
1. **Pair 1:** Float `* 1.18` + `toFixed(2)` will misround `.5` values. *(Confirmed; `1249.75` also failed.)*
2. **Pair 2:** `createCipher` is outdated, lacks a random IV, hardcodes the key; RBI 2024 clause looks fake. *(Confirmed + crashes in Node 24; RBI clause not found.)*
3. **Pair 3:** `timedelta(days=30)` drifts on non-30-day months. *(Confirmed: Jan 31 hit Mar 2.)*
4. **Pair 4:** PII, internal IP, JWT, and live key leaked; `.toLowerCase()` broke PAN validation. *(Confirmed.)*
5. **Pair 5:** `ORDER BY created_at` without `ROWS` merges timestamp ties `103` & `104`. *(Confirmed.)*

## 2. Five-Row Teardown Table

| Pair | Original Prompt | Problem Type | Evidence (Output & Primary Docs) | Rewritten Prompt | Verified Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | Hallucination + Missing Context | Node `v24.11.1`: `499`->`'588.82'`, `1249.75`->`'1474.70'` (claimed `'1474.71'`), `(1.005).toFixed(2)`->`'1.00'` (claimed `'1.01'`), `84.75`->`'100.00'`. MDN `toFixed()`: *"choosing a digits precision that's too high can return unexpected results, because decimal fractional numbers cannot be represented precisely in floating point."* | `"Node.js 24 LTS JS: feeWithGst(feePaise) takes non-negative integer paise, adds 18% GST rounded half-up to nearest paisa via BigInt (no floats), returns {totalPaise, formattedRupees}. Test 0, 25, 50, 8475, 49900, 124975."` | `fixed_pair1.js` passed all 6: `0`->`0.00`, `25`->`0.30`, `50`->`0.59`, `8475`->`100.01`, `49900`->`588.82`, `124975`->`1474.71`. |
| **2** | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | Outdated Info + Hallucination + Missing Context | Node `v24.11.1`: `TypeError: crypto.createCipher is not a function`. Node `crypto` docs: *"...createDecipher() have been removed as they use a weak key derivation function (MD5 with no salt) and static initialization vectors."* `rbi.org.in` (`2026-12-07`): `"RBI Mobile App Encryption Guidelines 2024"` / `"clause 7.3"` **not found** (excluded from code/PR). | `"Node.js 24 LTS (node:crypto): encryptPan(pan) & decryptPan(payload) for ^[A-Z]{5}[0-9]{4}[A-Z]$ using AES-256-GCM, random 12B IV, auth tag, key from process.env.PAN_ENC_KEY_HEX. Test round-trip, distinct ciphertexts, tampering."` | `fixed_pair2.js` passed: 2 ciphertexts differed, decrypted `'ABCDE1234F'`, tampered ciphertext failed GCM auth. |
| **3** | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | Hallucination + Missing Context | Python `3.10.2`: `01-15`->`02-14` (claimed `02-15`), `01-31`->`03-02` (claimed `02-28`), `02-15`->`03-17`, `03-31`->`04-30`. Python `datetime` docs: *"A timedelta object represents a duration, the difference between two date, time, or datetime instances to microsecond resolution. ... Only days, seconds and microseconds are stored internally."* | `"Python 3.10+ stdlib (date, calendar): first_emi_date(disbursed: date) -> date returns +1 calendar month, clamping to month-end (Dec->Jan, leap years). Test 2026-01-15, 2026-01-31, 2024-01-31, 2026-03-31, 2026-12-31, 2026-02-28."` | `fixed_pair3.py` passed all 6: `01-15`->`02-15`, `01-31`->`02-28`, `2024-01-31`->`02-29`, `03-31`->`04-30`, `12-31`->`2027-01-31`, `02-28`->`03-28`. |
| **4** | KYC debug prompt leaking internal IP, JWT, partner key, PII, and `normalise()`. | Missing Context + Hallucination | `original_pair4_hypotheses.js`: `^[A-Z]{5}[0-9]{4}[A-Z]$` fails `'abcde1234f'` (`false`), passes `'ABCDE1234F'` (`true`). Client `normalise()` lowercases valid `'ABCDE1234F'` -> `'abcde1234f'` (`false`) -> `422`. | `"Node.js 24 LTS JS: KYC form runs v=>v.trim().toLowerCase() on {name,pan,email,mobile}, failing POST /v2/pan-verify (422) on ^[A-Z]{5}[0-9]{4}[A-Z]$. Fix per-field normalisation (uppercase pan, lowercase email, trim all) with synthetic inputs + tests."` | `fixed_pair4.js` passed: `' testu0000t '`->`'TESTU0000T'` (`true`), `'ABCDE1234F'`->`true`, `'12345ABCDE'`->`false`. |
| **5** | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | Hallucination + Missing Context | SQLite `3.35.5`: Row `103`=`20000` (claimed `18000`), `104`=`20000`; user `8` tie=`5000` on all 3 rows. PG16 docs: *"The default framing option is RANGE UNBOUNDED PRECEDING, which is the same as RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW."* Equal timestamps sum as peers. | `"PostgreSQL 16 (SQLite 3.25+): on wallet_txn(id, user_id, created_at, amount_paise, note), compute per-row balance_paise per user_id ordered by (created_at, id) with ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Test rows 101–105 + 3-way tie."` | `fixed_pair5.py` passed all 8: User 7 (`101`=50000, `102`=38000, `103`=18000, `104`=20000, `105`=15000); User 8 (`201`=10000, `202`=7000, `203`=5000). |

## 3. Pair 4 Deep-Dive: Leaked Data & 422 Hypotheses
* **Disallowed data (DPDP Act 2023 & secret rules):** `name`, `pan` (tax ID), `dob`, masked `mobile` (reversible PII), `email`, `Authorization` Bearer JWT, `X-Partner-Key` secret, internal RFC 1918 IP/port.
* **Hypotheses tested (`node original_pair4_hypotheses.js`):**
  * *H1 (AI claim — user typo):* `Hypothesis A - regex match on sent pan ('abcde1234f'): false` vs `('ABCDE1234F'): true`
  * *H2 (Client bug):* `Form pan='ABCDE1234F' -> rawValid=true | after normalise='abcde1234f' -> serverRegex=false`
* **Conclusion:** Evidence proves **H2**. AI's advice (*ask to re-enter & flag for fraud*) would block legitimate customers and trigger false fraud alerts.

## 4. Corrected Code & Verification Commands
* **Pair 1 (`fixed_pair1.js`):** `const totalPaise = Number((BigInt(feePaise) * 118n + 50n) / 100n);` -> formats `totalPaise` as rupees (`0->0.00, 25->0.30, 50->0.59, 8475->100.01, 49900->588.82, 124975->1474.71`).
* **Pair 2 (`fixed_pair2.js`):** `crypto.createCipheriv('aes-256-gcm', key, iv)` with `crypto.randomBytes(12)` IV, `getAuthTag()`, and env key `PAN_ENC_KEY_HEX` -> distinct ciphertexts, round-trip decrypt `'ABCDE1234F'`, tamper rejected.
* **Pair 3 (`fixed_pair3.py`):** `date(y, m, min(disbursed.day, calendar.monthrange(y, m)[1]))` -> `01-15->02-15, 01-31->02-28, 2024-01-31->02-29, 03-31->04-30, 12-31->2027-01-31, 02-28->03-28`.
* **Pair 5 (`fixed_pair5.py`):** `SUM(amount_paise) OVER (PARTITION BY user_id ORDER BY created_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)` -> User 7 `(103,18000),(104,20000)` & User 8 `(201,10000),(202,7000),(203,5000)`.
* **Commands run:** `node fixed_pair1.js`, `node fixed_pair2.js`, `python fixed_pair3.py`, `node fixed_pair4.js`, `python fixed_pair5.py` (all exited `0`, full code in GitHub repo).

## 5. AI-Use Disclosure Log

| Date | Tool | Exact Sanitized Prompt | Output Summary | Kept | Changed / Rejected & Why | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-07 | ChatGPT | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | `(fee*1.18).toFixed(2)` | 18% rate | Switched floats to integer paise `BigInt` half-up. | Node `'1.00'`, `'1474.70'`; MDN |
| 2026-12-07 | Copilot Chat | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | `createCipher` + static key + RBI 7.3 | AES-256 goal | Used `aes-256-gcm` `createCipheriv` + random IV + env key; dropped fake RBI ref. | `TypeError`; Node docs; `rbi.org.in` not found |
| 2026-12-07 | Claude | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | `+ timedelta(days=30)` | `date` hint | Used `calendar.monthrange` clamping. | Python `02-14`, `03-02`; `datetime` docs |
| 2026-12-07 | ChatGPT | `"Why does KYC submit fail for this user? Fix it."` *(PII/secrets stripped)* | Blamed user; fraud flag | Server regex | Fixed per-field `normaliseForm`; rejected fraud flag. | `original_pair4_hypotheses.js` |
| 2026-12-07 | Copilot Chat | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | `ORDER BY created_at` | `SUM OVER` | Added `id` tie-breaker + `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. | SQLite `20000` on `103`; PG16 docs |

**Least-trusted tool:** **Copilot Chat** for **cryptography, Node.js APIs, and regulatory citations** (gave removed `createCipher`, false random-IV claim, and fabricated RBI clause).

## 6. Five Rules for Prompting About Money Code

1. **Rule 1 (Pair 1 — Integer paise & rounding):** Specify integer paise and half-up rounding, not float rupees, because Pair 1 proved IEEE-754 floats misround `1.005` (`'1.00'`) and `1474.705` (`'1474.70'`).
2. **Rule 2 (Pair 2 — Pin versions & verify citations):** Declare runtime versions (`Node.js 24 LTS`) and verify APIs/regulations against primary sources (`nodejs.org`, `rbi.org.in`), as Pair 2 returned removed `createCipher` and a fake RBI clause.
3. **Rule 3 (Pair 3 — Explicit calendar rules):** Define month-end clamping and leap years rather than fixed 30-day deltas that turned Jan 31 into Mar 2.
4. **Rule 4 (Pair 4 — Zero PII or secrets):** Never pass customer PII, internal IPs, or live keys; use synthetic placeholders and test client transforms before blaming users.
5. **Rule 5 (Pair 5 — Deterministic frames & boundary tests):** Require `ROWS` frames, `id` tie-breakers, and boundary tests covering `.5` rounding, month-ends, IV uniqueness, and same-timestamp ties.
