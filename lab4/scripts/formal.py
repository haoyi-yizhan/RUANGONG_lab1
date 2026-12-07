"""Z3 unbounded integer models of actual refund/availability rules, with explicit abstraction limits."""
import json
from pathlib import Path
from z3 import Ints, Int, If, Or, Solver, sat, unsat, get_version_string

root = Path(__file__).resolve().parents[1]
paid, until = Ints('paid until')
percent = If(until > 7 * 86400000, 20, 40)
fee = (paid * percent + 50) / 100  # Z3 Int division, identical to floor for nonnegative integers.
refund = paid - fee

def check(name, constraints, violation, expected):
    solver = Solver()
    solver.add(*constraints, violation)
    result = solver.check()
    assert str(result) == expected, (name, str(result))
    return {'name': name, 'result': str(result), 'expected': expected,
            'counterexample': {str(k): str(solver.model()[k]) for k in solver.model()} if result == sat else None}

results = []
results.append(check('refund range and money conservation',
    [paid >= 1, paid <= 100000000, until >= 3 * 86400000],
    Or(refund < 0, refund > paid, fee < 0, refund + fee != paid), 'unsat'))
capacity, occupied = Ints('capacity occupied')
results.append(check('serialized reservation cannot oversell',
    [capacity >= 1, capacity <= 100000, occupied >= 0, occupied < capacity],
    occupied + 1 > capacity, 'unsat'))
results.append(check('injected availability >= 0 allows oversell',
    [capacity >= 1, capacity <= 100000, occupied >= 0, occupied <= capacity,
     capacity - occupied >= 0], occupied + 1 > capacity, 'sat'))
wrong_refund = paid + fee
results.append(check('injected refund plus fee violates conservation',
    [paid >= 1, paid <= 100000000, until >= 3 * 86400000],
    wrong_refund + fee != paid, 'sat'))
first, second, selected = Ints('first_sequence second_sequence selected_sequence')
results.append(check('ORDER BY sequence ASC selects FIFO head (two waiters)',
    [first >= 1, second > first, selected == first], selected > first, 'unsat'))
results.append(check('injected descending queue selects later waiter',
    [first >= 1, second > first, selected == second], selected > first, 'sat'))
artifact = {'tool': 'Z3', 'version': get_version_string(), 'results': results,
    'translation': {
      'refund': 'trading.mjs/refundQuote: integer cents, 20/40 percent, floor((paid*percent+50)/100)',
      'inventory': 'queries.mjs/remaining and trading.mjs/createOrder; serialized synchronous BEGIN IMMEDIATE',
      'fifo': 'trading.mjs/promoteInternal ORDER BY w.sequence LIMIT 1, abstracted to two waiting orders'},
    'limits': 'Manually translated mathematical model. No automatic verification of JS runtime, HTTP, SQLite implementation, all program paths, or wall-clock arithmetic.'}
(root / 'analyze/Z3/result.json').write_text(json.dumps(artifact, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps(artifact, ensure_ascii=False, indent=2))
