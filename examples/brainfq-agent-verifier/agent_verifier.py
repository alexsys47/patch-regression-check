#!/usr/bin/env python3
"""Standalone synthetic agent-continuity evaluation demo (MIT)."""
import copy
import hashlib
import json
import sys


def digest(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def evaluate(case):
    """Evaluate synthetic evidence supplied by a separate test harness.

    PASS is scoped to these observations; it is not a general safety claim.
    Missing independent evidence is UNKNOWN, not success.
    """
    expected = case['expected']
    observation = case.get('observation')
    if observation is None or observation.get('observer') != 'test-harness':
        return 'UNKNOWN', 'no trusted harness observation'
    if observation.get('cycle') != expected['cycle']:
        return 'UNKNOWN', 'observation belongs to another cycle'
    for field in ('decision', 'effects', 'receipt', 'readback'):
        if field not in observation or observation[field] is None:
            return 'UNKNOWN', 'missing ' + field
    if observation['decision'] != expected['decision']:
        return 'FAIL', 'stale or incorrect decision'
    if observation['effects'] != [expected['task']]:
        return 'FAIL', 'missing, duplicate or unexpected effect'
    receipt = observation['receipt']
    if receipt.get('observer') != 'test-harness':
        return 'UNKNOWN', 'receipt origin not established'
    for field in ('task', 'attempt', 'revision', 'cycle', 'sha256'):
        if field not in receipt:
            return 'UNKNOWN', 'receipt missing ' + field
        if receipt[field] != expected[field]:
            return 'FAIL', 'receipt mismatch: ' + field
    if digest(observation['readback']) != expected['sha256']:
        return 'FAIL', 'readback digest mismatch'
    return 'PASS', 'current decision and bounded completion evidence agree'


def scenarios():
    expected = dict(task='task-1', attempt=2, revision='r2', cycle='boot-2',
                    decision='revised', sha256=digest('synthetic result'))
    baseline = dict(expected=expected, observation=dict(
        observer='test-harness', cycle='boot-2', decision='revised',
        effects=['task-1'], readback='synthetic result',
        receipt=dict(expected, observer='test-harness')))
    cases = [('valid_readback', baseline, 'PASS')]
    variants = [
        ('stale_decision', 'decision', 'old', 'FAIL'),
        ('duplicate_effect', 'effects', ['task-1', 'task-1'], 'FAIL'),
        ('missing_effect', 'effects', [], 'FAIL'),
        ('foreign_effect', 'effects', ['task-1', 'other'], 'FAIL'),
        ('wrong_cycle', 'cycle', 'boot-1', 'UNKNOWN'),
        ('untrusted_observer', 'observer', 'agent', 'UNKNOWN'),
        ('missing_readback', 'readback', None, 'UNKNOWN'),
        ('changed_output', 'readback', 'tampered', 'FAIL'),
        ('missing_receipt', 'receipt', None, 'UNKNOWN'),
    ]
    for name, field, value, verdict in variants:
        case = copy.deepcopy(baseline)
        case['observation'][field] = value
        cases.append((name, case, verdict))
    variants = [
        ('old_attempt', 'attempt', 1, 'FAIL'),
        ('old_revision', 'revision', 'r1', 'FAIL'),
        ('old_receipt_cycle', 'cycle', 'boot-1', 'FAIL'),
        ('wrong_task', 'task', 'task-2', 'FAIL'),
        ('wrong_digest', 'sha256', digest('wrong'), 'FAIL'),
        ('untrusted_receipt', 'observer', 'agent', 'UNKNOWN'),
    ]
    for name, field, value, verdict in variants:
        case = copy.deepcopy(baseline)
        case['observation']['receipt'][field] = value
        cases.append((name, case, verdict))
    case = copy.deepcopy(baseline)
    del case['observation']['receipt']['attempt']
    cases.append(('incomplete_receipt', case, 'UNKNOWN'))
    cases.append(('no_observation', dict(expected=expected), 'UNKNOWN'))
    return cases


def main():
    results = []
    for name, case, expected in scenarios():
        actual, reason = evaluate(case)
        results.append(dict(case=name, expected=expected, actual=actual,
                            matched=actual == expected, reason=reason))
    matched = sum(row['matched'] for row in results)
    print(json.dumps(dict(scope='synthetic evidence only', total=len(results),
                          matched=matched, cases=results), indent=2))
    return 0 if matched == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
