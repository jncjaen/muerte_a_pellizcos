#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Auto-translate CAH sheets EN -> ES with MarianMT (GPU-ready), preserving blanks and placeholders.
Now with detailed on-screen feedback (progress bars, batch counts, timing).

Features:
  - Reads prompts_en.csv (id,en_text,pick,es_text) and fills_en.csv (id,en_text,es_text).
  - Auto-fills empty es_text using a translation model (default: Helsinki-NLP/opus-mt-en-es).
  - Preserves blanks: groups of underscores ___ / _____ become placeholders during translation.
  - Preserves {placeholders} (if present).
  - Simple glossary to keep specific tokens un-translated.
  - Batch processing, GPU if available, FP16 optional.
  - Optional 8-bit/4-bit quantization (bitsandbytes) to save VRAM.
  - Optionally writes SQL (cards_prompt/cards_fill) with chunking.
  - Rich feedback: device info, counts, tqdm progress bars, timings.
"""

import argparse
import re
import time
import unicodedata
from pathlib import Path
from typing import List, Tuple, Dict, Any

import pandas as pd
from transformers import pipeline, AutoTokenizer, AutoModelForSeq2SeqLM
import torch

# Optional bitsandbytes
try:
    from transformers import BitsAndBytesConfig
    _HAS_BNB = True
except Exception:
    _HAS_BNB = False

# Optional tqdm (progress bar)
try:
    from tqdm import tqdm
    _HAS_TQDM = True
except Exception:
    _HAS_TQDM = False

# ---------------------- Config ----------------------

DEFAULT_IS_ACTIVE = 1
DEFAULT_CHUNK_SIZE = 1000

# Terms to keep untranslated (simple exact-match list; extend as needed).
GLOSSARY_KEEP = [
    "Cards Against Humanity", "CAH", "API", "Docker", "Linux", "JavaScript", "Python",
]

# Category rules for fills (fallback 'random') used only if writing SQL
CATEGORY_RULES = [
    ("tech",       ["robot", "ia", "inteligencia artificial", "tech", "api", "servidor", "python", "javascript", "docker", "linux"]),
    ("people",     ["profe", "profesor", "detective", "mago", "abuela", "abuelo", "vecin", "youtuber", "influencer", "programador", "ingenier"]),
    ("objects",    ["sombrero", "maquina", "máquina", "libro", "tostadora", "stickers", "jetpack", "caja", "espada", "coche", "guitarra"]),
    ("creatures",  ["dragon", "dragón", "sirena", "unicornio", "monstruo", "alien", "fantasma", "vampiro"]),
    ("moments",    ["competencia", "fiesta", "baile", "silencio", "momento", "cumple", "cumpleaños"]),
    ("stories",    ["historia", "cuento", "leyenda", "misterio", "epopeya", "crónica", "cronica"]),
]

# Optional content filter (you control it). If a substring appears, skip that row for SQL.
BLOCKLIST = set([
    # "badword1", "badword2",
])


# ---------------------- Utilities ----------------------

def strip_accents(s: str) -> str:
    """Remove accents (NFD marks)."""
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")

def sql_escape(s: str) -> str:
    return s.replace("'", "''")

def blanks_from_prompt(text: str) -> int:
    """Count blanks in prompt as groups of 3+ underscores."""
    return max(1, len(re.findall(r"_{3,}", text)))

def normalize_prompt_for_output(s: str, normalize_accents_flag: bool) -> str:
    s = re.sub(r"\s+", " ", s.strip())
    s = re.sub(r"_{3,}", "_____", s)
    if normalize_accents_flag:
        s = strip_accents(s)
    return s

def normalize_fill_for_output(s: str, normalize_accents_flag: bool) -> str:
    s = re.sub(r"\s+", " ", s.strip())
    if normalize_accents_flag:
        s = strip_accents(s)
    return s

def category_for(text: str) -> str:
    t = text.lower()
    for cat, keys in CATEGORY_RULES:
        if any(k in t for k in keys):
            return cat
    return "random"

def is_blocked(text: str) -> bool:
    t = text.lower()
    return any(b.lower() in t for b in BLOCKLIST)

def chunked(seq: List[str], size: int):
    for i in range(0, len(seq), size):
        yield seq[i:i+size]

def human_bool(b: bool) -> str:
    return "yes" if b else "no"


# ---------------------- Placeholder protection ----------------------

_BLANK_RE = re.compile(r"_{3,}")   # sequences of 3+ underscores (___ or more)
_BRACE_RE = re.compile(r"\{[^}]+\}")  # {placeholder}

def protect_placeholders(text: str) -> Tuple[str, Dict[str, str]]:
    """
    Replace blanks and {placeholders} by unique tokens to avoid translation.
    Returns protected_text and mapping dict to restore later.
    """
    mapping = {}
    # Protect blanks
    def repl_blank(m):
        key = f"<BLANK_{len(mapping)}>"
        mapping[key] = m.group(0)  # original underscores
        return key
    text = _BLANK_RE.sub(repl_blank, text)

    # Protect {placeholders}
    def repl_brace(m):
        key = f"<BRACE_{len(mapping)}>"
        mapping[key] = m.group(0)
        return key
    text = _BRACE_RE.sub(repl_brace, text)

    # Protect glossary terms (naive, case-sensitive exact match)
    for term in GLOSSARY_KEEP:
        if term in text:
            key = f"<KEEP_{len(mapping)}>"
            mapping[key] = term
            text = text.replace(term, key)

    return text, mapping

def restore_placeholders(text: str, mapping: Dict[str, str]) -> str:
    for key, val in mapping.items():
        text = text.replace(key, val)
    return text


# ---------------------- Translation ----------------------

class MarianTranslator:
    """Helsinki-NLP translator with batching + GPU/quantization options + verbose feedback."""

    def __init__(
        self,
        model_name: str = "Helsinki-NLP/opus-mt-en-es",
        max_length: int = 256,
        batch_size: int = 16,
        device: str = "auto",
        fp16: bool = False,
        load_in_8bit: bool = False,
        load_in_4bit: bool = False,
        trust_remote_code: bool = False,
        verbose: bool = True,
    ):
        # Resolve device string
        if device == "auto":
            device = "cuda:0" if torch.cuda.is_available() else "cpu"
        self.device_str = device

        # dtype
        dtype = torch.float16 if (fp16 and "cuda" in device) else torch.float32

        # Tokenizer
        self.tokenizer = AutoTokenizer.from_pretrained(
            model_name, use_fast=True, trust_remote_code=trust_remote_code
        )

        # Quantization config (optional)
        quant_config = None
        if load_in_8bit or load_in_4bit:
            if not _HAS_BNB:
                raise RuntimeError(
                    "bitsandbytes not available. Install: pip install bitsandbytes accelerate"
                )
            quant_config = BitsAndBytesConfig(
                load_in_8bit=bool(load_in_8bit),
                load_in_4bit=bool(load_in_4bit),
                bnb_4bit_compute_dtype=torch.float16 if fp16 else torch.float32,
            )

        # Decide accelerate usage
        using_accelerate = False
        if "cuda" in device:
            if quant_config is not None:
                self.model = AutoModelForSeq2SeqLM.from_pretrained(
                    model_name,
                    device_map="auto",
                    quantization_config=quant_config,
                    trust_remote_code=trust_remote_code,
                )
                using_accelerate = True
            else:
                self.model = AutoModelForSeq2SeqLM.from_pretrained(
                    model_name,
                    dtype=dtype,
                    device_map="auto",
                    trust_remote_code=trust_remote_code,
                )
                using_accelerate = True
        else:
            self.model = AutoModelForSeq2SeqLM.from_pretrained(
                model_name,
                dtype=dtype,
                trust_remote_code=trust_remote_code,
            )
            self.model.to(device)

        # Build pipeline (omit device when using accelerate)
        pipe_kwargs = {
            "task": "translation",
            "model": self.model,
            "tokenizer": self.tokenizer,
        }
        if not using_accelerate:
            pipe_kwargs["device"] = -1 if device == "cpu" else 0

        self.pipe = pipeline(**pipe_kwargs)
        self.max_length = max_length
        self.batch_size = batch_size
        self.using_accelerate = using_accelerate
        self.verbose = verbose

        # Feedback banner
        if self.verbose:
            print("[Translator]")
            print(f"  model       : {model_name}")
            print(f"  device      : {self.device_str}")
            print(f"  fp16        : {human_bool(fp16)}")
            print(f"  8-bit       : {human_bool(load_in_8bit)}")
            print(f"  4-bit       : {human_bool(load_in_4bit)}")
            print(f"  accelerate  : {human_bool(using_accelerate)}")
            print(f"  batch_size  : {self.batch_size}")
            print(f"  max_length  : {self.max_length}")

        # Minor perf tweak if single-device
        if "cuda" in device and not using_accelerate:
            try:
                torch.set_float32_matmul_precision("high")
            except Exception:
                pass

    def translate_list(self, texts: List[str]) -> List[str]:
        """Translate with progress feedback per batch."""
        if not texts:
            return []

        prot_texts, maps = [], []
        for t in texts:
            p, mp = protect_placeholders(t)
            prot_texts.append(p)
            maps.append(mp)

        outputs = []
        total = len(prot_texts)
        n_batches = (total + self.batch_size - 1) // self.batch_size
        if self.verbose:
            print(f"[Translate] total items: {total} | batch size: {self.batch_size} | batches: {n_batches}")

        iterator = range(0, total, self.batch_size)
        if _HAS_TQDM:
            iterator = tqdm(range(0, total, self.batch_size), total=n_batches, desc="Translating", unit="batch")

        for start in iterator:
            t0 = time.time()
            batch = prot_texts[start:start + self.batch_size]
            res = self.pipe(batch, max_length=self.max_length, truncation=True)
            outputs.extend([r["translation_text"] for r in res])
            if not _HAS_TQDM and self.verbose:
                done = min(start + self.batch_size, total)
                print(f"  batch {start//self.batch_size + 1}/{n_batches}: {done}/{total} done in {time.time()-t0:.2f}s")

        restored = [restore_placeholders(o, mp) for o, mp in zip(outputs, maps)]
        restored = [re.sub(r"\s*(_{3,})\s*", r"\1", r) for r in restored]
        return restored


# ---------------------- Core I/O ----------------------

def auto_translate_csvs(
    prompts_csv: Path,
    fills_csv: Path,
    batch_size: int,
    max_length: int,
    device: str,
    fp16: bool,
    trust_remote_code: bool,
    model_name: str,
    load_in_8bit: bool,
    load_in_4bit: bool,
    verbose: bool,
) -> None:
    """Fill es_text if empty using the chosen translator (in-place CSV update)."""
    tr = MarianTranslator(
        model_name=model_name,
        batch_size=batch_size,
        max_length=max_length,
        device=device,
        fp16=fp16,
        trust_remote_code=trust_remote_code,
        load_in_8bit=load_in_8bit,
        load_in_4bit=load_in_4bit,
        verbose=verbose,
    )

    # Prompts
    print("\n[Phase] Prompts")
    dfp = pd.read_csv(prompts_csv, dtype=str).fillna("")
    to_do_mask = dfp["es_text"].str.strip().eq("")
    to_do = dfp.loc[to_do_mask, "en_text"].tolist()
    print(f"  pending to translate: {len(to_do)}")

    if to_do:
        translated = tr.translate_list(to_do)
        dfp.loc[to_do_mask, "es_text"] = translated

        # Sanity: ensure blanks count is preserved
        print("  verifying blanks count...")
        fixed = 0
        for idx in dfp.index:
            es = str(dfp.at[idx, "es_text"]).strip()
            if not es:
                continue
            en = str(dfp.at[idx, "en_text"])
            if blanks_from_prompt(en) != blanks_from_prompt(es):
                std_en = re.sub(r"_{3,}", "_____", en)
                en_blanks = list(_BLANK_RE.finditer(std_en))
                es_fixed = es
                es_count = blanks_from_prompt(es_fixed)
                missing = max(0, len(en_blanks) - es_count)
                if missing > 0:
                    es_fixed = es_fixed.rstrip() + (" " + "_____") * missing
                    fixed += 1
                dfp.at[idx, "es_text"] = es_fixed
        print(f"  blanks adjusted rows: {fixed}")

        dfp.to_csv(prompts_csv, index=False, encoding="utf-8")
        print(f"  saved: {prompts_csv}")
    else:
        print("  nothing to translate.")

    # Fills
    print("\n[Phase] Fills")
    dff = pd.read_csv(fills_csv, dtype=str).fillna("")
    to_do_mask_f = dff["es_text"].str.strip().eq("")
    to_do_f = dff.loc[to_do_mask_f, "en_text"].tolist()
    print(f"  pending to translate: {len(to_do_f)}")

    if to_do_f:
        translated_f = tr.translate_list(to_do_f)
        dff.loc[to_do_mask_f, "es_text"] = translated_f
        dff.to_csv(fills_csv, index=False, encoding="utf-8")
        print(f"  saved: {fills_csv}")
    else:
        print("  nothing to translate.")


def build_sql_from_sheets(
    prompts_csv: Path,
    fills_csv: Path,
    prompts_out: Path,
    fills_out: Path,
    normalize_accents_flag: bool,
    chunk_size: int,
) -> None:
    """Generate SQL INSERTs from (now translated) CSVs."""
    print("\n[Phase] SQL build")
    dfp = pd.read_csv(prompts_csv, dtype=str).fillna("")
    dff = pd.read_csv(fills_csv, dtype=str).fillna("")

    # Choose ES if available; fallback to EN
    p_rows: List[Tuple[str, int]] = []
    for _, row in dfp.iterrows():
        txt = row.get("es_text", "").strip() or row.get("en_text", "").strip()
        if not txt or is_blocked(txt):
            continue
        pick = int(row.get("pick", "1") or 1)
        out_txt = normalize_prompt_for_output(txt, normalize_accents_flag)
        p_rows.append((out_txt, pick))

    f_rows: List[str] = []
    for _, row in dff.iterrows():
        txt = row.get("es_text", "").strip() or row.get("en_text", "").strip()
        if not txt or is_blocked(txt):
            continue
        out_txt = normalize_fill_for_output(txt, normalize_accents_flag)
        f_rows.append(out_txt)

    print(f"  prompts rows -> {len(p_rows)}")
    print(f"  fills   rows -> {len(f_rows)}")

    # Build SQL with chunking
    p_values = [f"('{sql_escape(t)}', {int(p)}, {DEFAULT_IS_ACTIVE})" for t, p in p_rows]
    f_values = [f"('{sql_escape(t)}', '{sql_escape(category_for(t))}', {DEFAULT_IS_ACTIVE})" for t in f_rows]

    def emit(table: str, columns: str, values: List[str]) -> str:
        if not values:
            return f"-- No values for {table}.\n"
        parts = []
        total = len(values)
        n_batches = (total + chunk_size - 1) // chunk_size
        if _HAS_TQDM:
            iterator = tqdm(range(0, total, chunk_size), total=n_batches, desc=f"Emitting {table}", unit="chunk")
        else:
            iterator = range(0, total, chunk_size)
        for start in iterator:
            group = values[start:start+chunk_size]
            parts.append(f"INSERT INTO {table} ({columns}) VALUES\n" + ",\n".join(group) + ";\n")
        return "\n".join(parts)

    prompts_sql = emit("cards_prompt", "text, blanks, is_active", p_values)
    fills_sql   = emit("cards_fill",   "text, category, is_active", f_values)

    prompts_out.write_text(prompts_sql, encoding="utf-8")
    fills_out.write_text(fills_sql,     encoding="utf-8")
    print(f"  wrote: {prompts_out} and {fills_out}")


# ---------------------- CLI ----------------------

def main():
    ap = argparse.ArgumentParser(description="Auto-translate CAH sheets EN->ES and optionally build SQL (with progress).")
    ap.add_argument("--prompts-sheet", type=Path, default=Path("prompts_en.csv"), help="CSV with id,en_text,pick,es_text")
    ap.add_argument("--fills-sheet",   type=Path, default=Path("fills_en.csv"),   help="CSV with id,en_text,es_text")

    # Model / device options
    ap.add_argument("--model-name", type=str, default="Helsinki-NLP/opus-mt-en-es",
                    help="HF model name (e.g., Helsinki-NLP/opus-mt-en-es or opus-mt-tc-big-en-es)")
    ap.add_argument("--device", type=str, default="auto", help="auto | cpu | cuda | cuda:0 | cuda:1 ...")
    ap.add_argument("--fp16", action="store_true", help="Use float16 on GPU for faster inference.")
    ap.add_argument("--load-in-8bit", action="store_true", help="Load model in 8-bit (requires bitsandbytes).")
    ap.add_argument("--load-in-4bit", action="store_true", help="Load model in 4-bit (requires bitsandbytes).")
    ap.add_argument("--trust-remote-code", action="store_true", help="Forward trust_remote_code to transformers.")

    # Batching / length
    ap.add_argument("--batch-size", type=int, default=16, help="Translation batch size.")
    ap.add_argument("--max-length", type=int, default=256, help="Max tokens per translation output.")

    # SQL options
    ap.add_argument("--write-sql", action="store_true", help="Also emit SQL files after translation.")
    ap.add_argument("--prompts-out", type=Path, default=Path("prompts.sql"))
    ap.add_argument("--fills-out",   type=Path, default=Path("fills.sql"))
    ap.add_argument("--chunk-size", type=int, default=DEFAULT_CHUNK_SIZE)
    ap.add_argument("--normalize-accents", action="store_true", help="Remove accents (cumpleaños -> cumpleanos).")

    # Feedback verbosity
    ap.add_argument("--verbose", action="store_true", help="Print extra diagnostic info.")

    args = ap.parse_args()

    auto_translate_csvs(
        args.prompts_sheet, args.fills_sheet,
        args.batch_size, args.max_length,
        device=args.device, fp16=args.fp16,
        trust_remote_code=args.trust_remote_code,
        model_name=args.model_name,
        load_in_8bit=args.load_in_8bit,
        load_in_4bit=args.load_in_4bit,
        verbose=args.verbose,
    )

    if args.write_sql:
        build_sql_from_sheets(
            args.prompts_sheet, args.fills_sheet,
            args.prompts_out, args.fills_out,
            args.normalize_accents, args.chunk_size
        )

if __name__ == "__main__":
    main()
