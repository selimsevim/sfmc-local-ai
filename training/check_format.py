"""Checks the text the model really gets.   python training/check_format.py PROMPTS.jsonl DATASET.jsonl..."""
import json, sys
from pathlib import Path
from transformers import AutoConfig, AutoTokenizer
from calls import parse_call
from format import MODEL, family, to_text, tools
tok, cfg = AutoTokenizer.from_pretrained(MODEL), AutoConfig.from_pretrained(MODEL)
read = lambda p: [json.loads(l) for l in Path(p).read_text().splitlines()]
rows = [to_text(tok, {"id": r["id"], "prompt": r["prompt"]}) for r in read(sys.argv[1])]
ids = tok([r["prompt"] for r in rows], add_special_tokens=False)["input_ids"]
one = lambda t: len(tok(t, add_special_tokens=False)["input_ids"]) == 1
one = lambda t: len(tok(t, add_special_tokens=False)["input_ids"]) == 1
q = family(tok) == "qwen"; print("family:", family(tok))
special = ("<|im_start|>", "<|im_end|>", "<|endoftext|>", "<tool_call>", "</tool_call>", "<think>", "</think>") if q else ("<bos>", "<start_of_turn>", "<end_of_turn>", "<start_function_declaration>", "<end_function_declaration>", "<start_function_call>", "<end_function_call>", "<start_function_response>", "<escape>")
print("special tokens are single tokens:", all(map(one, special)))
if q: print("thinking switched off in every prompt:", all(r["prompt"].endswith("<|im_start|>assistant\n<think>\n\n</think>\n\n") for r in rows))
else:
    print("exactly one <bos>, first:", all(x[0] == tok.bos_token_id and x.count(tok.bos_token_id) == 1 for x in ids))
    print("ends with the model's turn:", all(r["prompt"].endswith("<start_of_turn>model\n") for r in rows))
print("all tools declared in every prompt:", all((f'"name": "{t["function"]["name"]}"' if q else f"declaration:{t['function']['name']}" + "{") in r["prompt"] for r in rows for t in tools), len(tools))
print("text survives tokenising unchanged:", all(tok.decode(x) == r["prompt"] for x, r in zip(ids, rows)))
print(f"longest prompt {max(map(len, ids))}, tokenizer limit {tok.model_max_length}, model limit {getattr(cfg, "text_config", cfg).max_position_embeddings}")
for p in sys.argv[2:]:
    data = read(p); bad = [r["id"] for r in data if parse_call(to_text(tok, r)["completion"]) != r["expected"]]
    print(f"{Path(p).name}: label -> text -> parser gives the label back for {len(data) - len(bad)}/{len(data)}", bad[:3])
ex = to_text(tok, read(sys.argv[2])[0]); print(repr(ex["prompt"][:260])); print(repr(ex["prompt"][-160:] + " ==> " + ex["completion"]))
