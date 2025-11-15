"""
Script para generar fills.sql y prompts.sql a partir de los ficheros:
  - fills_esp.txt  (cada línea = texto de una carta fill)
  - prompts_esp.txt (formato: texto, numero_blanks)

Reglas:
  - Ignora líneas vacías o que empiezan por '#'.
  - Para fills: category se pone como 'custom'.
  - Escapa comillas simples para SQL (') => ('').
  - Agrupa los INSERT en batches para reducir tamaño de sentencias (por defecto 500).
    - Usa la estructura de la base de datos leída en 001_schema.sql pero
        el usuario requiere el orden para fills como: text, category, is_active.
                cards_fill(text, category, is_active)
                cards_prompt(text, blanks, is_active)

Resultado:
  - Crea fills.sql y prompts.sql en la misma carpeta.

Uso:
  python generate_sql.py

Puedes ajustar BATCH_SIZE si lo deseas.
"""

from __future__ import annotations
import os
from pathlib import Path

BASE_DIR = Path(__file__).parent
FILLS_TXT = BASE_DIR / "fills_esp.txt"
PROMPTS_TXT = BASE_DIR / "prompts_esp.txt"
FILLS_SQL = BASE_DIR / "fills.sql"
PROMPTS_SQL = BASE_DIR / "prompts.sql"

BATCH_SIZE = 500

def escape_sql(value: str) -> str:
    """Escapa comillas simples para uso en SQL."""
    return value.replace("'", "''").strip()

def read_lines(path: Path) -> list[str]:
    if not path.exists():
        raise FileNotFoundError(f"No se encontró el fichero: {path}")
    lines: list[str] = []
    with path.open('r', encoding='utf-8') as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith('#'):
                continue
            lines.append(line)
    return lines

def parse_prompts(lines: list[str]) -> list[tuple[str, int]]:
    parsed: list[tuple[str, int]] = []
    for i, line in enumerate(lines, start=1):
        # Esperamos una coma final + número: "Texto ..., 2"
        # Buscamos la última coma, para permitir comas internas en el texto.
        if ',' not in line:
            raise ValueError(f"Línea {i} de prompts sin coma separadora: {line}")
        last_comma = line.rfind(',')
        text_part = line[:last_comma].strip()
        blanks_part = line[last_comma + 1:].strip()
        if not blanks_part.isdigit():
            raise ValueError(f"Línea {i} de prompts con número inválido: {line}")
        blanks = int(blanks_part)
        if blanks < 1:
            raise ValueError(f"Línea {i} de prompts con blanks < 1: {line}")
        parsed.append((text_part, blanks))
    return parsed

def chunk(iterable, size: int):
    for i in range(0, len(iterable), size):
        yield iterable[i:i+size]

def generate_fills_sql(lines: list[str]) -> str:
    # Orden requerido: (text, category, is_active)
    values = [f"('{escape_sql(l)}', 'custom', 1)" for l in lines]
    statements = []
    for batch in chunk(values, BATCH_SIZE):
        stmt = "INSERT INTO cards_fill (text, category, is_active) VALUES\n  " + ",\n  ".join(batch) + ";"
        statements.append(stmt)
    return "\n\n".join(statements) + "\n"

def generate_prompts_sql(parsed: list[tuple[str, int]]) -> str:
    values = [f"('{escape_sql(text)}', {blanks}, 1)" for text, blanks in parsed]
    statements = []
    for batch in chunk(values, BATCH_SIZE):
        stmt = "INSERT INTO cards_prompt (text, blanks, is_active) VALUES\n  " + ",\n  ".join(batch) + ";"
        statements.append(stmt)
    return "\n\n".join(statements) + "\n"

def write_file(path: Path, content: str):
    path.write_text(content, encoding='utf-8')
    print(f"[OK] Generado {path.name} ({len(content.splitlines())} líneas)")

def main():
    fills_lines = read_lines(FILLS_TXT)
    prompts_lines = read_lines(PROMPTS_TXT)
    parsed_prompts = parse_prompts(prompts_lines)

    fills_sql_content = generate_fills_sql(fills_lines)
    prompts_sql_content = generate_prompts_sql(parsed_prompts)

    write_file(FILLS_SQL, fills_sql_content)
    write_file(PROMPTS_SQL, prompts_sql_content)

    print("Resumen:")
    print(f"  Fills: {len(fills_lines)} líneas -> {FILLS_SQL.name}")
    print(f"  Prompts: {len(parsed_prompts)} líneas -> {PROMPTS_SQL.name}")
    print("Importación (ejemplo):")
    print("  docker compose exec -T db mysql -ucarduser -pcardpass cardgame < cards/fills.sql")
    print("  docker compose exec -T db mysql -ucarduser -pcardpass cardgame < cards/prompts.sql")

if __name__ == "__main__":
    main()
