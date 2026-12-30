"""One fine-tuning run, fully logged.

    python training/train.py --name E3-s1 --data datasets/training/train-1500.jsonl --seed 1 [--epochs 3 | --steps N]

Writes runs/NAME/: config.json, log.jsonl (one line per step), summary.json, predictions per epoch on the validation files, and the merged model.
Never reads datasets/testing. The benchmark is run separately, on finished models."""
import argparse, hashlib, json, math, os, random, time
from pathlib import Path
import torch
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer
from format import LIMIT, to_text
from predict import predict

p = argparse.ArgumentParser()
p.add_argument("--name", required=True); p.add_argument("--data", required=True); p.add_argument("--model", default=os.environ.get("MODEL_DIR", "google/functiongemma-270m-it"))
p.add_argument("--method", choices=["lora", "full"], default="lora"); p.add_argument("--lr", type=float, default=1e-4)
p.add_argument("--rank", type=int, default=16); p.add_argument("--alpha", type=int, default=32)
p.add_argument("--epochs", type=int, default=3); p.add_argument("--steps", type=int); p.add_argument("--batch", type=int, default=32); p.add_argument("--micro", type=int, default=16)
p.add_argument("--seed", type=int, default=1); p.add_argument("--eval-every-epoch", action="store_true"); p.add_argument("--no-save", action="store_true"); p.add_argument("--val", help="folder of prompt files to answer at the end, instead of the three standard sets")
a = p.parse_args()
assert "testing" not in a.data
random.seed(a.seed); torch.manual_seed(a.seed)
out = Path("runs") / a.name; out.mkdir(parents=True, exist_ok=True)

tok = AutoTokenizer.from_pretrained(a.model)
raw = Path(a.data).read_bytes()
rows = [to_text(tok, json.loads(l)) for l in raw.decode().splitlines()]
items = []
for r in rows:
    x, y = tok(r["prompt"], add_special_tokens=False)["input_ids"], tok(r["completion"], add_special_tokens=False)["input_ids"]
    assert len(x) + len(y) <= LIMIT, f"{r['id']} would be truncated"
    items.append((x + y, len(x)))

dev = "cuda" if torch.cuda.is_available() else "cpu"
dtype = torch.bfloat16 if dev == "cuda" else torch.float32
model = AutoModelForCausalLM.from_pretrained(a.model, dtype=torch.float32, attn_implementation="sdpa").to(dev)
# Every linear layer except the output. For FunctionGemma: q, k, v, o, gate, up, down. Qwen3.5 adds its linear-attention layers.
targets = sorted({n.split(".")[-1] for n, m in model.named_modules() if isinstance(m, torch.nn.Linear) and "lm_head" not in n})
if a.method == "lora":
    model = get_peft_model(model, LoraConfig(r=a.rank, lora_alpha=a.alpha, lora_dropout=0.0, task_type="CAUSAL_LM",
        target_modules=targets))
core = model.base_model.model if a.method == "lora" else model
train = [q for q in model.parameters() if q.requires_grad]
opt = torch.optim.AdamW(train, lr=a.lr, weight_decay=0.01)
per_epoch = math.ceil(len(items) / a.batch); total = a.steps or per_epoch * a.epochs; warm = max(1, total // 20)
sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min((s + 1) / warm, max(0.0, 0.5 * (1 + math.cos(math.pi * max(0, s - warm) / max(1, total - warm))))))
config = {**vars(a), "lora_targets": targets if a.method == "lora" else None, "examples": len(items), "data_sha256": hashlib.sha256(raw).hexdigest(), "optimizer_steps": total, "trainable_parameters": sum(q.numel() for q in train), "commit": os.environ.get("COMMIT"), "gpu": torch.cuda.get_device_name() if dev == "cuda" else dev}
(out / "config.json").write_text(json.dumps(config, indent=2))

def loss_sum(batch):
    n = max(len(x) for x, _ in batch)
    ids = torch.tensor([x + [tok.pad_token_id] * (n - len(x)) for x, _ in batch], device=dev)
    mask = torch.tensor([[1] * len(x) + [0] * (n - len(x)) for x, _ in batch], device=dev)
    want = torch.tensor([[s <= t < len(x) for t in range(1, n)] + [False] for x, s in batch], device=dev)  # positions that predict a completion token
    h = core.model(input_ids=ids, attention_mask=mask, use_cache=False).last_hidden_state
    logits = core.lm_head(h[want]).float()  # only where needed: the vocabulary has 262k entries
    return torch.nn.functional.cross_entropy(logits, ids.roll(-1, 1)[want], reduction="sum")

VAL = {"hand": "datasets/validation/validation.jsonl", "unseen": "datasets/validation/validation-unseen.jsonl", "development": "datasets/development/development.jsonl"}
if a.val: VAL = {f.stem: str(f) for f in sorted(Path(a.val).glob("*.jsonl"))}
assert not any("testing" in f or "benchmark" in f for f in VAL.values())
def evaluate(tag):
    with torch.autocast(dev, dtype=dtype, enabled=dev == "cuda"):
        for k, f in VAL.items():
            res = predict(model, tok, [json.loads(l) for l in Path(f).read_text().splitlines()])
            (out / f"{k}-{tag}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in res))

log = (out / "log.jsonl").open("w"); step = tokens = learned = 0; spent = 0.0; epoch = 0
while step < total:
    epoch += 1; order = random.sample(range(len(items)), len(items)); model.train()
    for b in range(0, len(order), a.batch):
        t = time.time(); batch = [items[i] for i in order[b:b + a.batch]]; k = sum(len(x) - s for x, s in batch); value = 0.0
        for m in range(0, len(batch), a.micro):
            with torch.autocast(dev, dtype=dtype, enabled=dev == "cuda"):
                l = loss_sum(batch[m:m + a.micro]) / k
            l.backward(); value += l.item()
        norm = torch.nn.utils.clip_grad_norm_(train, 1.0).item(); lr = sched.get_last_lr()[0]
        opt.step(); sched.step(); opt.zero_grad(set_to_none=True)
        step += 1; tokens += sum(len(x) for x, _ in batch); learned += k; spent += time.time() - t
        log.write(json.dumps({"step": step, "epoch": epoch, "loss": round(value, 5), "lr": lr, "grad_norm": round(norm, 3), "tokens": tokens, "seconds": round(spent, 1)}) + "\n"); log.flush()
        if step >= total: break
    if a.eval_every_epoch and step < total: evaluate(f"epoch{epoch}")
if a.method == "lora": model.save_pretrained(out / "adapter")  # small, and saved before anything else can go wrong
evaluate("final")
(out / "summary.json").write_text(json.dumps({**config, "epochs_run": epoch, "final_loss": value, "training_tokens": tokens, "completion_tokens": learned, "training_seconds": round(spent, 1), "peak_gpu_gb": round(torch.cuda.max_memory_allocated() / 1e9, 1) if dev == "cuda" else None}, indent=2))
if not a.no_save:
    m = model.merge_and_unload() if a.method == "lora" else model
    m.to(torch.bfloat16).save_pretrained(out / "model"); tok.save_pretrained(out / "model")
print(f"{a.name}: {step} steps, {tokens:,} tokens, {spent:.0f}s, loss {value:.4f}")
