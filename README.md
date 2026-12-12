# Sikkabyte Technologies — Sprint 1: Prompt Teardown

**Author:** Ratovoarisoa Mendrika Manjaka Ricardo  
**Main Deliverable:** [`teardown.md`](./teardown.md)

## Structure
- `teardown.md` — Complete 5-row prompt teardown table, initial predictions vs. verified findings, primary documentation citations, Pair 4 PII/secret audit & 422 hypothesis testing, corrected code + outputs, AI-use disclosure log, and five rules for prompting about money code.
- `original_pair1.js` .. `original_pair5.py` — Exact reproduction scripts of the unverified AI outputs.
- `fixed_pair1.js` .. `fixed_pair5.py` — Corrected implementations with boundary test assertions.

## Re-run Verification
```powershell
node original_pair1.js
node original_pair2.js
python original_pair3.py
node original_pair4_hypotheses.js
python original_pair5.py

node fixed_pair1.js
node fixed_pair2.js
python fixed_pair3.py
node fixed_pair4.js
python fixed_pair5.py
```
