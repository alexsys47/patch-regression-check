# BrainFQ Agent Verifier — standalone demonstration

An offline proof of concept for checking evidence about persistent AI agent continuity. It uses only synthetic examples and Python's standard library. It contains no private BrainFQ implementation or data and does not require BrainFQ, an API, credentials, or a model.

## Reproduce

From this directory, run:

```sh
python3 agent_verifier.py
python3 -O agent_verifier.py
```

Each command prints a JSON report and returns exit code 0 only when every verdict matches the fixture's expected verdict. The fixtures exercise stale decisions, duplicate effects, mismatched attempts and revisions, incorrect readback bytes and missing evidence.

Recorded local run: Python 3.13.5, 18/18 expected verdicts matched in both modes; the reports were byte-identical. Expected verdict distribution: 1 PASS, 10 FAIL, 7 UNKNOWN. The source Git blob is 466fbdeb82bf7b1649531c42b47da7a1b1791a3e.

## Boundaries

The observations and trusted-observer labels are constructed fixtures, not authenticated measurements. The demo does not execute agents, simulate a real process restart, prove that observations are trustworthy, or certify production safety. Actual failure injection, separately instrumented observers, validated input schemas and framework integrations are proposed next steps.

License: MIT (see repository LICENSE).

## Español

Demostración local e independiente para comprobar evidencias de continuidad de agentes. Los 18 escenarios son sintéticos; no prueban un reinicio real ni certifican la seguridad de un agente. No requiere el motor privado BrainFQ, servicios de pago ni acceso a Internet. Ejecute los comandos anteriores para reproducir los resultados.
