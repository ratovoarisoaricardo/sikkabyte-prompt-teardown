# Pair 3 Fixed: Calendar-aware +1 month EMI due date with month-end clamping
import calendar
from datetime import date


def first_emi_date(disbursed: date) -> date:
    """Return the first EMI due date one calendar month after disbursed, clamping to month-end."""
    if not isinstance(disbursed, date):
        raise TypeError("disbursed must be a datetime.date instance")
    year = disbursed.year + (1 if disbursed.month == 12 else 0)
    month = 1 if disbursed.month == 12 else disbursed.month + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(disbursed.day, last_day))


tests = [
    (date(2026, 1, 15), date(2026, 2, 15), "mid-month Jan -> Feb"),
    (date(2026, 1, 31), date(2026, 2, 28), "non-leap month-end Jan 31 -> Feb 28"),
    (date(2024, 1, 31), date(2024, 2, 29), "leap year month-end Jan 31 -> Feb 29"),
    (date(2026, 3, 31), date(2026, 4, 30), "31-day -> 30-day month clamp"),
    (date(2026, 12, 31), date(2027, 1, 31), "year rollover Dec -> Jan"),
    (date(2026, 2, 28), date(2026, 3, 28), "Feb 28 -> Mar 28"),
]

for inp, expected, label in tests:
    actual = first_emi_date(inp)
    assert actual == expected, f"Failed {label}: {actual} != {expected}"
    print(f"PASS {inp.isoformat()} -> {actual.isoformat()} [{label}]")
