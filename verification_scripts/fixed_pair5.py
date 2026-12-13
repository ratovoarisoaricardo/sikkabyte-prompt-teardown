# Pair 5 Fixed: Deterministic ROWS frame with tie-breaker (created_at, id)
import sqlite3

conn = sqlite3.connect(":memory:")
cur = conn.cursor()

cur.execute("""
CREATE TABLE wallet_txn (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    note TEXT
)
""")

rows = [
    (101, 7, "2026-10-01 09:00:00", 50000, "add money"),
    (102, 7, "2026-10-02 18:30:00", -12000, "electricity bill"),
    (103, 7, "2026-10-03 10:15:00", -20000, "merchant payment"),
    (104, 7, "2026-10-03 10:15:00", 2000, "cashback on 103"),
    (105, 7, "2026-10-04 08:05:00", -5000, "mobile recharge"),
    # User 8: 3-way timestamp tie
    (201, 8, "2026-11-01 12:00:00", 10000, "initial deposit"),
    (202, 8, "2026-11-01 12:00:00", -3000, "fee 1"),
    (203, 8, "2026-11-01 12:00:00", -2000, "fee 2"),
]
cur.executemany("INSERT INTO wallet_txn VALUES (?, ?, ?, ?, ?)", rows)

fixed_query = """
SELECT id, created_at, amount_paise,
       SUM(amount_paise) OVER (
           PARTITION BY user_id
           ORDER BY created_at, id
           ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
       ) AS balance_paise
FROM wallet_txn
WHERE user_id = ?
ORDER BY created_at, id;
"""

res_u7 = cur.execute(fixed_query, (7,)).fetchall()
expected_u7 = [
    (101, "2026-10-01 09:00:00", 50000, 50000),
    (102, "2026-10-02 18:30:00", -12000, 38000),
    (103, "2026-10-03 10:15:00", -20000, 18000),
    (104, "2026-10-03 10:15:00", 2000, 20000),
    (105, "2026-10-04 08:05:00", -5000, 15000),
]
assert res_u7 == expected_u7, f"User 7 mismatch: {res_u7}"
print("PASS User 7 running balances:")
for r in res_u7:
    print(" ", r)

res_u8 = cur.execute(fixed_query, (8,)).fetchall()
expected_u8 = [
    (201, "2026-11-01 12:00:00", 10000, 10000),
    (202, "2026-11-01 12:00:00", -3000, 7000),
    (203, "2026-11-01 12:00:00", -2000, 5000),
]
assert res_u8 == expected_u8, f"User 8 mismatch: {res_u8}"
print("PASS User 8 (3-way timestamp tie):")
for r in res_u8:
    print(" ", r)
