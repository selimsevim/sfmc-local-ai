# Training

The code that made the training data and trained the models. The app does not use this folder. The finished data is on Hugging Face: [sfmc-local-ai-training](https://huggingface.co/datasets/SelimSevim/sfmc-local-ai-training).

| File | Purpose |
|---|---|
| `bank/`, `scenarios/` | Made-up companies, situations and wordings |
| `generate.ts`, `expand.ts`, `assemble.ts` | Version 1: lookups and questions, 3,000 examples |
| `changes.ts`, `relabel.ts`, `assemble-v2.ts` | Version 2: creating, copying and deleting, 8,400 examples |
| `steps.ts`, `assemble-v3.ts` | Version 3: copying, queries and several steps, 11,400 examples |
| `format.py`, `calls.py`, `check_format.py` | From an example to the text the model sees, and back |
| `train.py`, `predict.py` | One training run, and the answers of a model |

Settings for both models: Qwen3.5 0.8B, LoRA with rank 16 and alpha 32, learning rate 0.0003, 3 epochs, batch 32. Three seeds each, and the one with the best result on development data was kept.

Some intermediate files are not published, so the folder shows how the data was made, but does not rebuild every file. Every example was compared with the benchmark (`npm run leakage -- FILE`), and those too close to it were removed. The benchmark was never a source for examples.

The companies, people and records are invented. An AI model wrote the wordings, and programs combined them.
