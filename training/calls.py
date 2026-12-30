"""Reads both call syntaxes into {"name", "arguments"}, or None.
FunctionGemma: call:name{key:<escape>text<escape>,list:[...],object:{...}}
Qwen:          <tool_call><function=name><parameter=key>text, or JSON for lists</parameter></function></tool_call>"""
import json, os, re
from pathlib import Path

SCHEMA = {f["name"]: f["parameters"]["properties"] for f in json.loads((Path(__file__).resolve().parent.parent / os.environ.get("FUNCTIONS", "model/functions.json")).read_text())}

def parse_qwen(text):
    """One call as {"name", "arguments"}, several as a list. None if any of them is cut off."""
    found = re.findall(r"<tool_call>\s*<function=([^>\n]+)>(.*?)</function>", text, re.S); out = []
    if not found or len(found) != text.count("<function="): return None
    for name, body in found:
        args = {}
        for k, v in re.findall(r"<parameter=([^>\n]+)>\n?(.*?)\n?</parameter>", body, re.S):
            kind = SCHEMA.get(name, {}).get(k, {}).get("type")
            if kind not in (None, "string"):  # the syntax has no types, so the schema decides, as model servers do
                try: v = json.loads(v)
                except ValueError: pass  # stays text and fails the schema check
            args[k] = v
        out.append({"name": name, "arguments": args})
    return out if len(out) > 1 else out[0]

def parse_call(text):
    if "<function=" in text: return parse_qwen(text)
    m = re.search(r"<start_function_call>\s*call:(\w+)", text)
    if not m:
        return None
    s, i = text, m.end()
    E = "<escape>"
    def value():
        nonlocal i
        if s.startswith(E, i):
            j = s.index(E, i + len(E)); v = s[i + len(E):j]; i = j + len(E); return v
        if s[i] == "{":
            i += 1; out = {}
            while s[i] != "}":
                if s[i] == ",": i += 1
                if s.startswith(E, i): k = value()
                else:
                    j = s.index(":", i); k = s[i:j].strip(); i = j
                assert s[i] == ":"; i += 1
                out[k] = value()
            i += 1; return out
        if s[i] == "[":
            i += 1; out = []
            while s[i] != "]":
                if s[i] == ",": i += 1
                out.append(value())
            i += 1; return out
        j = re.compile(r"[,}\]]").search(s, i).start(); raw = s[i:j].strip()
        if j == i and s[i] != ",": raise ValueError("bracket in the wrong place")  # would never move forward
        i = j
        if raw in ("true", "false"): return raw == "true"
        try: return int(raw)
        except ValueError: pass
        try: return float(raw)
        except ValueError: return raw
    try:
        args = value() if s[i] == "{" else {}
        return {"name": m.group(1), "arguments": args}
    except (ValueError, IndexError, AssertionError, AttributeError):
        return None

if __name__ == "__main__":
    t = "<start_function_call>call:read_rows{conditions:[{field:<escape>A<escape>,op:<escape>eq<escape>,value:<escape>x, {y}<escape>}],de:<escape>T<escape>,limit:5}<end_function_call>"
    assert parse_call(t) == {"name": "read_rows", "arguments": {"conditions": [{"field": "A", "op": "eq", "value": "x, {y}"}], "de": "T", "limit": 5}}
    assert parse_call("I cannot help") is None and parse_call("<start_function_call>call:x{a:<escape>b") is None
    q = "<tool_call>\n<function=read_rows>\n<parameter=de>\nT\n</parameter>\n<parameter=conditions>\n[{\"field\": \"A\", \"op\": \"eq\", \"value\": \"5\"}]\n</parameter>\n<parameter=limit>\n5\n</parameter>\n</function>\n</tool_call>"
    assert parse_call(q) == {"name": "read_rows", "arguments": {"de": "T", "conditions": [{"field": "A", "op": "eq", "value": "5"}], "limit": 5}}
    assert parse_call(q[:80]) is None and parse_call("<tool_call>\n<function=lookup_record>\n<parameter=value>\n123\n</parameter>\n</function>")["arguments"] == {"value": "123"}
    assert [c["arguments"]["de"] for c in parse_call(q + "\n" + q.replace("\nT\n", "\nU\n"))] == ["T", "U"] and parse_call(q + "\n" + q[:80]) is None  # several calls, and one cut off
    for broken in ("{a:[<escape>b<escape>}", "{a:]", "{a:[1,2", "{a:{b:}]}", "{", "{a:[}", "{a:[[}]}", "{a:<escape>b<escape>]"):
        parse_call("<start_function_call>call:x" + broken + "<end_function_call>")  # must return, whatever it says
    import random
    random.seed(1)
    for _ in range(50000):
        parse_call("<start_function_call>call:x{" + "".join(random.choice(["{", "}", "[", "]", ",", ":", "a", "1", "<escape>"]) for _ in range(random.randint(1, 14))))
    print("ok")
