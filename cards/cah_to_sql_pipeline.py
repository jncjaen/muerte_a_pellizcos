#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Pipeline to convert CAH-like JSON (English-only) into Spanish SQL inserts.

Workflow:
  1) export-sheets: read JSON (English), produce two CSV files to translate:
        prompts_en.csv: id,en_text,pick
        fills_en.csv  : id,en_text
     -> You (or your team) fill "es_text" column in both files.

  2) build-sql: read the translated CSVs (with es_text), generate SQL:
        INSERT INTO cards_prompt (text, blanks, is_active) ...
        INSERT INTO cards_fill   (text, category, is_active) ...

Also supports:
  - from-plaintext mode: if you already have Spanish prompts/fills as .txt
  - accent normalization
  - deduplication
  - chunked INSERTs
  - preview N rows
  - fallback to English for missing translations

Your DB schema:
  - cards_prompt(text, blanks, is_active)
  - cards_fill(text, category, is_active)
"""

import argparse
import csv
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import List, Tuple, Dict, Iterable, Set, Optional

# ---------------------- Config ----------------------

DEFAULT_IS_ACTIVE = 1
DEFAULT_CHUNK_SIZE = 1000

# Simple keyword→category mapping for fills (fallback 'random').
CATEGORY_RULES = [
    ("tech",       ["robot", "ia", "inteligencia artificial", "tech", "api", "servidor", "python", "javascript", "docker", "linux"]),
    ("people",     ["profe", "profesor", "detective", "mago", "abuela", "abuelo", "vecin", "youtuber", "influencer", "programador", "ingenier"]),
    ("objects",    ["sombrero", "maquina", "máquina", "libro", "tostadora", "stickers", "jetpack", "caja", "espada", "coche", "guitarra"]),
    ("creatures",  ["dragon", "dragón", "sirena", "unicornio", "monstruo", "alien", "fantasma", "vampiro"]),
    ("moments",    ["competencia", "fiesta", "baile", "silencio", "momento", "cumple", "cumpleaños"]),
    ("stories",    ["historia", "cuento", "leyenda", "misterio", "epopeya", "crónica", "cronica"]),
]

# Content filters you control (case-insensitive).
BLOCKLIST: Set[str] = set([
    # Add substrings you don't want in DB (you curate this).
])
ALLOWLIST: Set[str] = set([
    # Add exact strings to force-include even if BLOCKLIST matches.
])

# ---------------------- Helpers ----------------------

def strip_accents(s: str) -> str:
    """Normalize accents to ASCII (NFD -> remove marks)."""
    return "".join(
        c for c in unicodedata.normalize("NFD", s)
        if unicodedata.category(c) != "Mn"
    )

def sql_escape(s: str) -> str:
    """Escape single quotes for SQL string literals."""
    return s.replace("'", "''")

def collapse_ws(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip())

def blanks_from_prompt(text: str) -> int:
    """Count blanks in prompt as groups of 3+ underscores."""
    return max(1, len(re.findall(r"_{3,}", text)))

def category_for(text: str) -> str:
    """Guess a category for fills."""
    t = text.lower()
    for cat, keys in CATEGORY_RULES:
        if any(k in t for k in keys):
            return cat
    return "random"

def normalize_prompt_for_output(s: str, normalize_accents_flag: bool) -> str:
    """Normalize prompt text for OUTPUT (keep semantics)."""
    s = collapse_ws(s)
    s = re.sub(r"_{3,}", "_____", s)  # unify blanks
    if normalize_accents_flag:
        s = strip_accents(s)
    return s

def normalize_fill_for_output(s: str, normalize_accents_flag: bool) -> str:
    """Normalize fill text for OUTPUT (keep semantics)."""
    s = collapse_ws(s)
    if normalize_accents_flag:
        s = strip_accents(s)
    return s

def dedup_key(s: str, normalize_accents_flag: bool) -> str:
    """Key to deduplicate across small variations."""
    base = collapse_ws(s).lower()
    base = re.sub(r"_{3,}", "_____", base)
    if normalize_accents_flag:
        base = strip_accents(base)
    return base

def chunked(seq: List[str], size: int) -> Iterable[List[str]]:
    for i in range(0, len(seq), size):
        yield seq[i:i+size]

def is_blocked(text: str) -> bool:
    if text in ALLOWLIST:
        return False
    t = text.lower()
    for term in BLOCKLIST:
        if term.lower() in t:
            return True
    return False

# ---------------------- IO: JSON ----------------------

def load_cah_json(path: Path) -> Tuple[List[str], List[Dict[str, int]]]:
    """
    Read CAH-like JSON with minimal assumptions:
      - white: list[str] OR list[{'text': str}]
      - black: list[str] OR list[{'text': str, 'pick': int}]
    We IGNORE packs and languages (your file is English-only).
    Returns:
      white_texts: list[str]
      black_items: list[{'text': str, 'pick': int}]
    """
    data = json.loads(path.read_text(encoding="utf-8"))

    white_raw = data.get("white", [])
    black_raw = data.get("black", [])

    white: List[str] = []
    for w in white_raw:
        if isinstance(w, str):
            white.append(w)
        elif isinstance(w, dict):
            txt = w.get("text") or w.get("content") or ""
            if txt:
                white.append(txt)

    black: List[Dict[str, int]] = []
    for b in black_raw:
        if isinstance(b, str):
            black.append({"text": b, "pick": 1})
        elif isinstance(b, dict):
            txt = b.get("text") or b.get("content") or ""
            pick = int(b.get("pick", 1) or 1)
            if txt:
                black.append({"text": txt, "pick": pick})

    return white, black

# ---------------------- CSV Sheets ----------------------

def write_prompts_sheet(path: Path, black: List[Dict[str, int]]) -> None:
    """
    Create prompts_en.csv with columns: id,en_text,pick,es_text
    """
    with path.open("w", newline="", encoding="utf-8") as f:
        wr = csv.writer(f)
        wr.writerow(["id", "en_text", "pick", "es_text"])
        for i, item in enumerate(black):
            wr.writerow([i, item["text"], int(item["pick"]), ""])

def write_fills_sheet(path: Path, white: List[str]) -> None:
    """
    Create fills_en.csv with columns: id,en_text,es_text
    """
    with path.open("w", newline="", encoding="utf-8") as f:
        wr = csv.writer(f)
        wr.writerow(["id", "en_text", "es_text"])
        for i, txt in enumerate(white):
            wr.writerow([i, txt, ""])

def read_prompts_sheet(path: Path) -> List[Tuple[str, int, str]]:
    """
    Read prompts CSV columns: id,en_text,pick,es_text
    Returns list of tuples (es_or_en, pick, lang_source)
      - es_or_en: chosen text (es_text if available, otherwise en_text)
      - pick: blanks
      - lang_source: "es" or "en" to know fallback
    """
    out = []
    with path.open("r", newline="", encoding="utf-8") as f:
        rd = csv.DictReader(f)
        for row in rd:
            en = row.get("en_text", "") or ""
            es = row.get("es_text", "") or ""
            pick = int(row.get("pick", "1") or 1)
            out.append((es if es.strip() else en, pick, "es" if es.strip() else "en"))
    return out

def read_fills_sheet(path: Path) -> List[Tuple[str, str]]:
    """
    Read fills CSV columns: id,en_text,es_text
    Returns list of tuples (es_or_en, lang_source)
    """
    out = []
    with path.open("r", newline="", encoding="utf-8") as f:
        rd = csv.DictReader(f)
        for row in rd:
            en = row.get("en_text", "") or ""
            es = row.get("es_text", "") or ""
            out.append((es if es.strip() else en, "es" if es.strip() else "en"))
    return out

# ---------------------- Exporters ----------------------

def build_prompt_values(rows: List[Tuple[str, int, str]], normalize_accents_flag: bool, fallback_en: bool) -> List[str]:
    values = []
    seen: Set[str] = set()
    for text, pick, src in rows:
        if src == "en" and not fallback_en:
            # skip until translated
            continue
        if not text:
            continue
        if is_blocked(text):
            continue
        key = dedup_key(text, normalize_accents_flag)
        if key in seen:
            continue
        seen.add(key)
        out_txt = normalize_prompt_for_output(text, normalize_accents_flag)
        values.append(f"('{sql_escape(out_txt)}', {int(pick)}, {DEFAULT_IS_ACTIVE})")
    return values

def build_fill_values(rows: List[Tuple[str, str]], normalize_accents_flag: bool, fallback_en: bool) -> List[str]:
    values = []
    seen: Set[str] = set()
    for text, src in rows:
        if src == "en" and not fallback_en:
            # skip until translated
            continue
        if not text:
            continue
        if is_blocked(text):
            continue
        key = dedup_key(text, normalize_accents_flag)
        if key in seen:
            continue
        seen.add(key)
        out_txt = normalize_fill_for_output(text, normalize_accents_flag)
        cat = category_for(out_txt)
        values.append(f"('{sql_escape(out_txt)}', '{sql_escape(cat)}', {DEFAULT_IS_ACTIVE})")
    return values

def export_insert_statements(values: List[str], table: str, columns: str, chunk_size: int) -> str:
    if not values:
        return f"-- No values for {table}.\n"
    chunks = []
    for group in chunked(values, chunk_size):
        stmt = f"INSERT INTO {table} ({columns}) VALUES\n" + ",\n".join(group) + ";\n"
        chunks.append(stmt)
    return "\n".join(chunks)

# ---------------------- CLI ----------------------

def cmd_export_sheets(args):
    white, black = load_cah_json(args.json)
    # write English sheets to translate
    write_prompts_sheet(args.prompts_sheet, black)
    write_fills_sheet(args.fills_sheet, white)
    print(f"Sheets written: {args.prompts_sheet} and {args.fills_sheet}")
    print("Fill the 'es_text' column in both files, then run 'build-sql'.")

def cmd_build_sql(args):
    prompts_rows = read_prompts_sheet(args.prompts_sheet)
    fills_rows   = read_fills_sheet(args.fills_sheet)

    prompt_values = build_prompt_values(prompts_rows, args.normalize_accents, args.fallback_en)
    fill_values   = build_fill_values(fills_rows,   args.normalize_accents, args.fallback_en)

    if args.preview > 0:
        print(f"Preview prompts ({min(args.preview,len(prompt_values))} rows):")
        for v in prompt_values[:args.preview]:
            print("  ", v)
        print(f"Preview fills   ({min(args.preview,len(fill_values))} rows):")
        for v in fill_values[:args.preview]:
            print("  ", v)

    prompts_sql = export_insert_statements(
        prompt_values, "cards_prompt", "text, blanks, is_active", args.chunk_size
    )
    fills_sql = export_insert_statements(
        fill_values, "cards_fill", "text, category, is_active", args.chunk_size
    )

    Path(args.prompts_out).write_text(prompts_sql, encoding="utf-8")
    Path(args.fills_out).write_text(fills_sql, encoding="utf-8")

    print(f"OK: wrote {args.prompts_out} ({len(prompt_values)} rows) and {args.fills_out} ({len(fill_values)} rows).")

def cmd_from_plaintext(args):
    # Load Spanish already-prepared .txt lists
    prompts_lines = [ln.rstrip("\n") for ln in Path(args.prompts).read_text(encoding="utf-8").splitlines() if ln.strip()]
    fills_lines   = [ln.rstrip("\n") for ln in Path(args.fills).read_text(encoding="utf-8").splitlines() if ln.strip()]

    prompts_rows = [(p, blanks_from_prompt(p), "es") for p in prompts_lines]
    fills_rows   = [(f, "es") for f in fills_lines]

    prompt_values = build_prompt_values(prompts_rows, args.normalize_accents, fallback_en=False)
    fill_values   = build_fill_values(fills_rows,   args.normalize_accents, fallback_en=False)

    if args.preview > 0:
        print(f"Preview prompts ({min(args.preview,len(prompt_values))} rows):")
        for v in prompt_values[:args.preview]:
            print("  ", v)
        print(f"Preview fills   ({min(args.preview,len(fill_values))} rows):")
        for v in fill_values[:args.preview]:
            print("  ", v)

    prompts_sql = export_insert_statements(
        prompt_values, "cards_prompt", "text, blanks, is_active", args.chunk_size
    )
    fills_sql = export_insert_statements(
        fill_values, "cards_fill", "text, category, is_active", args.chunk_size
    )

    Path(args.prompts_out).write_text(prompts_sql, encoding="utf-8")
    Path(args.fills_out).write_text(fills_sql, encoding="utf-8")

    print(f"OK: wrote {args.prompts_out} and {args.fills_out} (plaintext mode).")

def main():
    ap = argparse.ArgumentParser(description="CAH JSON (EN) -> Spanish SQL pipeline.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    # 1) export-sheets
    ap_exp = sub.add_parser("export-sheets", help="Export English CSV sheets to translate.")
    ap_exp.add_argument("--json", type=Path, required=True, help="Path to CAH-like JSON (English-only).")
    ap_exp.add_argument("--prompts-sheet", type=Path, default=Path("prompts_en.csv"), help="Output CSV for prompts.")
    ap_exp.add_argument("--fills-sheet",   type=Path, default=Path("fills_en.csv"),   help="Output CSV for fills.")
    ap_exp.set_defaults(func=cmd_export_sheets)

    # 2) build-sql
    ap_bld = sub.add_parser("build-sql", help="Build SQL from translated CSV sheets.")
    ap_bld.add_argument("--prompts-sheet", type=Path, default=Path("prompts_en.csv"), help="Input CSV (with es_text).")
    ap_bld.add_argument("--fills-sheet",   type=Path, default=Path("fills_en.csv"),   help="Input CSV (with es_text).")
    ap_bld.add_argument("--prompts-out",   type=Path, default=Path("prompts.sql"),    help="Output SQL for prompts.")
    ap_bld.add_argument("--fills-out",     type=Path, default=Path("fills.sql"),      help="Output SQL for fills.")
    ap_bld.add_argument("--normalize-accents", action="store_true", help="Remove accents (cumpleaños -> cumpleanos).")
    ap_bld.add_argument("--chunk-size", type=int, default=DEFAULT_CHUNK_SIZE, help="Max rows per INSERT.")
    ap_bld.add_argument("--preview", type=int, default=0, help="Print N example VALUES before writing files.")
    ap_bld.add_argument("--fallback-en", action="store_true",
                        help="If a row lacks es_text, fall back to en_text instead of skipping.")
    ap_bld.set_defaults(func=cmd_build_sql)

    # 3) from-plaintext (already Spanish)
    ap_txt = sub.add_parser("from-plaintext", help="Build SQL from Spanish plaintext files.")
    ap_txt.add_argument("--prompts", type=Path, required=True, help="Spanish prompts .txt (___ marks blanks).")
    ap_txt.add_argument("--fills",   type=Path, required=True, help="Spanish fills .txt.")
    ap_txt.add_argument("--prompts-out",   type=Path, default=Path("prompts.sql"))
    ap_txt.add_argument("--fills-out",     type=Path, default=Path("fills.sql"))
    ap_txt.add_argument("--normalize-accents", action="store_true")
    ap_txt.add_argument("--chunk-size", type=int, default=DEFAULT_CHUNK_SIZE)
    ap_txt.add_argument("--preview", type=int, default=0)
    ap_txt.set_defaults(func=cmd_from_plaintext)

    args = ap.parse_args()
    args.func(args)

if __name__ == "__main__":
    main()
