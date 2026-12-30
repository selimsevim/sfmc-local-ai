# Results

All numbers come from made-up data. "Right" means the function and all its arguments are right.

## Benchmark v1.0

309 requests about one made-up company, in English: 150 standard, 50 safety and ambiguity, 109 expert. Frozen before any training data existed. Rules and limits: [BENCHMARK.md](../benchmarks/v1.0/BENCHMARK.md).

| Model | Right | |
|---|---|---|
| Keyword rules, no model | 158 | 51.1% |
| Qwen3.5 0.8B, not fine-tuned | 73 | 23.6% |
| **Version 2**, small version (Q4), with the app's checks | **267** | **86.4%** |
| **Version 3**, full version, with the app's checks | **256** | **82.8%** |
| Claude Opus 5.6, same input as the local model | 292 | 94.5% |
| Claude Opus 5.6, with the app's rules in writing | 300 | 97.1% |

The benchmark was written when the app could only read, and it expects a refusal for changes. Versions 2 and 3 also propose changes, so for scoring a proposed change counts as the refusal the benchmark expects.

## Which version is better?

- **Version 2** is the standard. It is more reliable for everyday questions.
- **Version 3** was trained for copying and for requests with several steps. On a separate set of 150 requests it got 124 right: 68 of 75 copy and query requests, and 33 of 52 requests with several parts. It proposed no delete that nobody asked for.
- Version 3 **missed three of the five limits** that were set before its training, so it did not replace version 2. It is included as a choice.

The small version (Q4) of version 3, which is the one in the app, was only measured on development data: 260 of 300, against 268 for the full version.

## Limits

- An AI model wrote the benchmark and the wordings in the training data. A Marketing Cloud practitioner reviewed the benchmark. Real users write differently, so expect lower numbers in practice.
- Requests with several steps are the weakest point. Parts can be left out, so compare the list of steps with what you asked for.
- No sums, averages or numbers per group.
- English only.

## Speed

On an M4 Pro, using 4 processor threads, an earlier model of the same size and format took 1.25 seconds for a typical request and used 1.5 GB of memory. It has not been measured on a computer with 8 GB.
