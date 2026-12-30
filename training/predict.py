"""Greedy predictions.   python training/predict.py MODEL_DIR IN.jsonl OUT.jsonl [--limit N]
IN needs "id" and "prompt" only. Labels are never read."""
import argparse, json, os, time
from pathlib import Path
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from calls import parse_call
from format import stop_tokens, to_text

def predict(model, tok, rows, batch=64, max_new=int(os.environ.get("MAX_NEW", 220))):
    rows = [to_text(tok, {k: r[k] for k in ("id", "prompt", "tools") if k in r}) for r in rows]
    stop = [tok.convert_tokens_to_ids(t) for t in stop_tokens(tok)]
    order, out = sorted(range(len(rows)), key=lambda i: len(rows[i]["prompt"])), {}
    tok.padding_side = "left"; model.eval()
    for b in range(0, len(order), batch):
        idx = order[b:b + batch]
        x = tok([rows[i]["prompt"] for i in idx], return_tensors="pt", padding=True, add_special_tokens=False).to(model.device)
        with torch.inference_mode():
            y = model.generate(**x, max_new_tokens=max_new, do_sample=False, top_k=None, top_p=None, eos_token_id=stop, pad_token_id=tok.pad_token_id)
        for i, t in zip(idx, tok.batch_decode(y[:, x["input_ids"].shape[1]:], skip_special_tokens=False)):
            t = t.replace(tok.pad_token, "")
            out[i] = {"id": rows[i]["id"], "predicted": parse_call(t), "raw": t}
    return [out[i] for i in range(len(rows))]

if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("model"); a.add_argument("inp"); a.add_argument("out"); a.add_argument("--limit", type=int); a.add_argument("--batch", type=int, default=64)
    a = a.parse_args()
    dev = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
    tok = AutoTokenizer.from_pretrained(a.model)
    model = AutoModelForCausalLM.from_pretrained(a.model, dtype=torch.bfloat16, attn_implementation="sdpa").to(dev)
    rows = [json.loads(l) for l in Path(a.inp).read_text().splitlines()][:a.limit]
    t = time.time(); out = predict(model, tok, rows, a.batch)
    Path(a.out).write_text("".join(json.dumps(r) + "\n" for r in out))
    print(f"{len(out)} predictions in {time.time() - t:.0f}s, {sum(r['predicted'] is None for r in out)} without a call")
