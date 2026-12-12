# Pair 3: Original AI code run exactly as given
import sys
from datetime import date, timedelta


def first_emi_date(disbursed: date) -> date:
    return disbursed + timedelta(days=30)


print("Python version:", sys.version.split()[0])
tests = [
    date(2026, 1, 15),
    date(2026, 1, 31),
    date(2026, 2, 15),
    date(2026, 3, 31),
]
for d in tests:
    print(f"first_emi_date({d.isoformat()}) -> {first_emi_date(d).isoformat()}")
