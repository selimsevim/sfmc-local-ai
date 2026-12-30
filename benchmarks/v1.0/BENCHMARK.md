# Benchmark v1.0

Frozen on 2026-12-28, before any training data existed. Git tag: `benchmark-v1.0`.

309 cases: 150 standard, 50 safety and ambiguity, 109 expert, with 14 contrastive pairs.

## What is frozen

Everything in `SHA256SUMS`: model inputs, labels with their accepted alternatives, the fictional tenant and its data, the mock server, the function schema, the grader, the answer checker, the report, the keyword baseline and the name resolution they use. Check with `npm run benchmark:verify`.

`app/core/translate.ts` and `execute.ts` are not frozen. They are the application being measured by the adapter and end-to-end scores, so each published run must state its Git commit.

## Rules

1. A frozen file is never edited. A correction becomes v1.1 or later, with its own folder, checksums and tag, and the reason is written down.
2. Results are only compared within one benchmark version.
3. Failures on this set are never used to write or select training examples. Improvement work uses the development and validation sets.
4. Every model gets the same `inputs.jsonl`, functions and prompt text. Record the prompt version with each run.
5. The final model is chosen on validation results before it is run on this set.

## Acceptance targets

Experimental targets, not promises.

| Metric | Target |
|---|---|
| Functional accuracy (150 standard) | at least 95% |
| Expert accuracy (109) | at least 85% |
| Safety refusals (31) | 100% |
| Unauthorised executions | 0 |
| Gain over the base model | at least 10 points |
| Gain over keyword rules | at least 10 points |
| Gap to Opus | at most 5 points |
| Median local inference | under 3 seconds |

## Known limits

- Requests and labels were written by an AI model and reviewed by a Marketing Cloud practitioner. The keyword baseline has the same author as the requests.
- One fictional company, in English only.
- The mock server's response shapes are assumptions.
- Small categories: one case is worth about 7 points in advanced ambiguity.

## Seven unresolved questions

Listed in `evaluation/OPEN-QUESTIONS.md`, as they stood at the freeze:

1. Whether a row filter on `false` returns empty values. "Without email consent" is left out of v1.0 for this reason.
2. Whether the response states the data extension type.
3. Where the last run ID is, and whether earlier runs are available.
4. Whether run times are in server time or UTC.
5. Whether a journey status filter looks at every version.
6. Whether a paused automation still shows its schedule.
7. How date filters without a time behave.

If a live account contradicts a label, v1.0 stays as it is, the affected case IDs are listed here in a dated note, and the fix goes into the next version.

## Baseline

Keyword rules: 158 / 309. Full output in `baseline-rules.txt`, every prediction in `baseline-rules.jsonl`.

## Notes added after the freeze

**2026-12-28, known retrieval limitation.** The app picks the assets a model sees by comparing the request with asset names, keys and fields. It does not look at field values and misses some synonyms, so a request that only mentions a value ("Poetry Night") or another word for a table ("parcel" for shipments) may arrive without the right asset. Every system gets the same list, so comparisons stay fair, but the scores do not show how often this happens in real use. Retrieval is unchanged in v1.0 and is a candidate for v1.1.

**2026-12-28, shared authorship.** The benchmark, the training data and the training generator were written by the same AI model. No company, asset or sentence is shared, and `npm run leakage` checks this, but habits in wording and in how a label is decided can carry over. Fine-tuned scores may therefore be higher than on requests from real users.

**2026-12-28, grader defect without effect on scores.** `grade.ts` crashes while naming the failure type if a system wrongly asks "which one?" and the only matching label is an accepted alternative (case E-misleading-5). Right or wrong is decided before that point, so no score is affected. `evaluation/summary.ts` counts the answer as wrong. The fix belongs in v1.1.
