# Pair 5: Original AI SQL query tested on SQLite (sqlite3 built-in)
import sqlite3

print("SQLite version:", sqlite3.sqlite_version)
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
]
cur.executemany("INSERT INTO wallet_txn VALUES (?, ?, ?, ?, ?)", rows)

ai_query = """
SELECT id, created_at, amount_paise,
       SUM(amount_paise) OVER (PARTITION BY user_id ORDER BY created_at) AS balance_paise
FROM wallet_txn
ORDER BY created_at, id;
"""

print("\n--- Original AI Query Output (Dataset 1: rows 101-105) ---")
for r in cur.execute(ai_query):
    print(r)

# Additional tie test: two same-timestamp debits for user 8
cur.executemany("INSERT INTO wallet_txn VALUES (?, ?, ?, ?, ?)", [
    (201, 8, "2026-11-01 12:00:00", 10000, "initial deposit"),
    (202, 8, "2026-11-01 12:00:00", -3000, "fee 1"),
    (203, 8, "2026-11-01 12:00:00", -2000, "fee 2"),
])
print("\n--- Original AI Query Output (Dataset 2: user 8, 3-way timestamp tie) ---")
for r in cur.execute("SELECT id, created_at, amount_paise, SUM(amount_paise) OVER (PARTITION BY user_id ORDER BY created_at) AS balance_paise FROM wallet_txn WHERE user_id = 8 ORDER BY created_at, id;"):
    print(r)
