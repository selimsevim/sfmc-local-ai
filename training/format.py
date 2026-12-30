"""Turns a dataset into a model's own prompt and completion text, and reports real token lengths.

    python training/format.py IN.jsonl [OUT.jsonl]        needs transformers, jinja2, sentencepiece

Each family uses its native chat template, tool declaration and call syntax. The request text, the 19 functions and the labels are the same for all.
Only the completion is trained on. MODEL_DIR may point to a local copy of the model.
"""
import json, os, sys
from pathlib import Path
from transformers import AutoTokenizer

MODEL = os.environ.get("MODEL_DIR", "google/functiongemma-270m-it")
SYSTEM = "You are a model that can do function calling with the following functions"  # FunctionGemma's fixed trigger sentence
LIMIT = int(os.environ.get("LIMIT", 4096))
functions = json.loads((Path(__file__).resolve().parent.parent / os.environ.get("FUNCTIONS", "model/functions.json")).read_text())  # version 2: FUNCTIONS=model/functions-v2.json
tools = [{"type": "function", "function": f} for f in functions]

def family(tok):
    return "qwen" if "<function=" in (tok.chat_template or "") else "functiongemma"

def stop_tokens(tok):
    return ("<|im_end|>", "<|endoftext|>") if family(tok) == "qwen" else ("<end_function_call>", "<end_of_turn>", "<eos>")

def to_text(tok, row):
    qwen = family(tok) == "qwen"
    # Qwen's template writes its own system text around the tools, so it gets no extra one.
    messages = [*([] if qwen else [{"role": "developer", "content": SYSTEM}]), {"role": "user", "content": row["prompt"]}]
    use = [t for t in tools if t["function"]["name"] in row["tools"]] if "tools" in row else tools  # "tools" is only used by the baseline check
    options = {"tools": use, "tokenize": False, **({"enable_thinking": False} if qwen else {})}
    prompt = tok.apply_chat_template(messages, add_generation_prompt=True, **options)
    out = {"id": row["id"], "prompt": prompt}
    if "expected" in row:
        many = row["expected"] if isinstance(row["expected"], list) else [row["expected"]]  # several things in one request: several calls, in order
        text = lambda args: {k: ("true" if v else "false") if isinstance(v, bool) else v for k, v in args.items()}  # the template would write True, model servers read true
        calls = [{"type": "function", "function": {**c, "arguments": text(c["arguments"])}} for c in many]
        full = tok.apply_chat_template([*messages, {"role": "assistant", "content": "", "tool_calls": calls}] if qwen else [*messages, {"role": "assistant", "tool_calls": calls}], **options)
        assert full.startswith(prompt), row["id"]
        out["completion"] = full[len(prompt):].removesuffix("\n") if qwen else full[len(prompt):]
    return out

def main():
    tok = AutoTokenizer.from_pretrained(MODEL)
    rows = [to_text(tok, json.loads(l)) for l in Path(sys.argv[1]).read_text().splitlines()]
    size = [len(x) for x in tok([r["prompt"] + r.get("completion", "") for r in rows], add_special_tokens=False)["input_ids"]]
    s = sorted(size)
    print(f"{Path(sys.argv[1]).name}: {len(rows)} rows | tokens min {s[0]}, median {s[len(s)//2]}, p95 {s[int(len(s)*.95)]}, max {s[-1]} | over {LIMIT}: {sum(x > LIMIT for x in s)}")
    assert s[-1] <= LIMIT, "would be truncated"
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text("".join(json.dumps(r) + "\n" for r in rows))

if __name__ == "__main__":
    main()
