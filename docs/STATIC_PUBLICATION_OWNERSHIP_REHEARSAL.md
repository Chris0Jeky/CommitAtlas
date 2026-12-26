# Two-theme ownership and recovery rehearsal

Candidate based on `43868252cf7300c6469d129634595550528c5427`. This is a test fixture, not a way to publish a site. Nothing changes in the generator, Action, CLI, or package exports.

## What is connected

The [rehearsal](../packages/static/tests/publication-ownership-rehearsal.test.mjs) connects the existing shadow planner, disk-backed control store and recovery planner. It creates its own temporary repository with **dark and light** outputs. Each starts with two payloads, a manifest, and an unclaimed sibling. The next generation replaces one payload, creates one, and retires one in each theme. Both themes must finish on the same generation; the manifest is checked against the exact payload bytes.

The fixture holds a separate pin for its own prior manifest. Its named entries must have lengths and digests; an existing file that happens to equal the proposed new bytes is not ownership. A restart discards all in-memory plans and expected bytes, opens a fresh store, reads the persisted journal and phase, and selects rollback or roll-forward from that phase. Normal release and reacquisition represent an operator-resolved lock. They do **not** implement stale-lock removal.

| Injected stop | First recovery writes (both themes) | Generation after recovery | Second recovery writes |
| --- | ---: | --- | ---: |
| Before dark manifest | 6 | Previous | 0 |
| After dark / before light manifest (each boundary independently) | 7 | Previous | 0 |
| After light manifest / before committed status (each independently) | 8 | Previous | 0 |
| After committed status | 0 | Next | 0 |

An interruption during rollback leaves **7 of 8** operations for the next opener. A separate test reintroduces two known previous files after commit and verifies exactly two roll-forward writes: payload, then manifest. It does not describe this as an expected power-loss state.

## Refusal evidence

- Matching-but-unowned file, changed prior manifest and legacy name-only entries: no transaction is published.
- Mid-recovery drift, file symlink, multiply linked file or substituted output directory: visible output snapshot unchanged, outside sentinel untouched. Directory containment failure leaves the real store lock deliberately in place.
- Traversal, absolute names, control paths and unlisted files are outside the fixture's tiny destination vocabulary. No handling of untrusted repositories or adversarial concurrent writers is claimed.

## Run it

From a clean checkout with the repository's Node dependencies installed:

```sh
npm --prefix packages/static run build
node --test packages/static/tests/publication-ownership-rehearsal.test.mjs
npm --prefix packages/static test
```

Local Linux / Node 24.24.0: **15/15** focused, **445/445** static-package tests, no skips. Three independent changes to disposable copies of compiled modules were rejected by the focused tests: treating `committing` as already committed (6 failing tests), omitting rollback's manifest steps (5), and ignoring unowned destinations (1). No mutant is in the candidate.

The stops occur between operations, not during syscalls or machine power loss. Windows reparse-point behavior, native Windows durability and concurrent rename containment are not qualified. See [the four required operator decisions](STATIC_PUBLICATION_RECOVERY.md#open-decisions-before-production-enablement): ownership migration, status exposure, stale locks, and directory flush policy. None are changed or implicitly approved here.
