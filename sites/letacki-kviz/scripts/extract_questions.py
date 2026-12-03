import json
import re
import sys
from pathlib import Path

import pdfplumber


ROOT = Path(__file__).resolve().parents[3]
SOURCE_DIR = ROOT / "literatura"
OUTPUT = Path(__file__).resolve().parents[1] / "dist" / "questions.json"

SUBJECTS = [
    ("S1.Vazduhoplovni propisi-.pdf", "propisi", "Vazduhoplovni propisi"),
    ("S2.Opste znanje o vazduhoplovu.pdf", "vazduhoplov", "Opšte znanje o vazduhoplovu"),
    ("S3.Performanse leta i planiranje.pdf", "performanse", "Performanse leta i planiranje"),
    ("S4.Ljudske mogucnosti.pdf", "ljudske-mogucnosti", "Ljudske mogućnosti"),
    ("S5.Meteorologija.pdf", "meteorologija", "Meteorologija"),
    ("S6.Navigacija.pdf", "navigacija", "Navigacija"),
    ("S7.Operativne Procedure.pdf", "procedure", "Operativne procedure"),
    ("S8.Teorija letenja.pdf", "teorija-letenja", "Teorija letenja"),
    ("S9.Komunikacije.pdf", "komunikacije", "Komunikacije"),
]


def clean(value: str) -> str:
    value = value.replace("ñ", "đ").replace("Ñ", "Đ")
    value = value.replace("\u00ad", "").replace("\ufb01", "fi")
    value = re.sub(r"\s+", " ", value).strip()
    value = re.sub(r"\s+([,.;:!?])", r"\1", value)
    return value


def is_noise(line: str) -> bool:
    line = clean(line)
    if not line:
        return True
    patterns = [
        r"^[PS]PL\s*[-–]",
        r"^Najnovije informacije",
        r"^Period važenja",
        r"^\d+\s*/\s*\d+$",
        r"^NAPOMENA:?$",
        r"^Pregled pitanja:?$",
        r"^PPL\s+(?:Meteo|Kom)[ -]+\d+\.jpg(?:\s+\d+)?$",
        r"^Trenutno su tačni odgovori",
        r"^Prilikom polaganja ispita",
    ]
    return any(re.search(pattern, line, re.I) for pattern in patterns)


def detect_format(text: str) -> str:
    if len(re.findall(r"(?m)^\s*[a-d][.)]\s+", text)) > 20:
        return "letters"
    if len(re.findall(r"(?m)^\s*[1-4]\)\s+", text)) > 20:
        return "numeric_paren"
    return "numeric_dot"


def parse_pdf(path: Path, subject_id: str, subject_name: str):
    with pdfplumber.open(path) as pdf:
        page_texts = [page.extract_text(x_tolerance=1, y_tolerance=3) or "" for page in pdf.pages]

    sample = "\n".join(page_texts)
    style = detect_format(sample)
    _, key_heading, key_text = sample.partition("Pregled tačnih odgovora")
    key = {
        int(number): int(answer) - 1
        for number, answer in re.findall(r"(\d+)\.\s*[-–]\s*([1-4])\b", key_text)
    }
    if style == "numeric_dot" and not key_heading:
        raise ValueError(f"{path.name}: missing answer key")
    if style == "letters":
        question_re = re.compile(r"^\s*(\d+)\.\s+(.*)$")
        answer_re = re.compile(r"^\s*([a-d])[.)]\s+(.*)$", re.I)
    elif style == "numeric_paren":
        question_re = re.compile(r"^\s*(\d+)\.\s+(.*)$")
        answer_re = re.compile(r"^\s*([1-4])\)\s+(.*)$")
    else:
        question_re = re.compile(r"^\s*(\d+)\s*[-–]\s+(.*)$")
        answer_re = re.compile(r"^\s*([1-4])\.\s+(.*)$")

    questions = []
    current = None
    active = None

    def finish():
        nonlocal current, active
        if not current:
            return
        current["question"] = clean(current["question"])
        current["options"] = [
            clean(re.sub(r"\s+(?:12\]\s*2\s+)?PPL\s+(?:Meteo|Kom)[ -]+\d+\.jpg(?:\s+\d+)?$", "", item, flags=re.I))
            for item in current["options"] if clean(item)
        ]
        if subject_id == "meteorologija" and current["number"] == 122:
            current["question"] = current["question"].removeprefix("1")
        if current["question"] and len(current["options"]) >= 2:
            current["correct"] = key[current["number"]] if key else 0
            questions.append(current)
        current = None
        active = None

    in_appendix = False
    for page_number, page_text in enumerate(page_texts, start=1):
        for raw in page_text.splitlines():
            line = clean(raw)
            if re.match(r"^(?:Prilozi\s*:|Pregled tačnih odgovora|Slika\s+(?:PPL|br\b))", line, re.I):
                in_appendix = True
                break
            if is_noise(line):
                continue
            q_match = question_re.match(line)
            a_match = answer_re.match(line)

            if q_match:
                number = int(q_match.group(1))
                # Question numbers are sequential; numeric answer lines can only be
                # mistaken for a question in malformed source text.
                if style != "letters" and current and current["options"]:
                    expected = current["number"] + 1
                    if number != expected:
                        current["options"][-1] += " " + line
                        continue
                finish()
                current = {
                    "id": f"{subject_id}-{number}",
                    "subject": subject_id,
                    "number": number,
                    "page": page_number,
                    "question": q_match.group(2),
                    "options": [],
                }
                active = "question"
                continue

            if a_match and current:
                current["options"].append(a_match.group(2))
                active = "answer"
                continue

            if current and active == "answer" and current["options"]:
                current["options"][-1] += " " + line
            elif current:
                current["question"] += " " + line
        if in_appendix:
            break

    finish()

    for expected, item in enumerate(questions, start=1):
        if item["number"] != expected:
            raise ValueError(
                f"{path.name}: expected question {expected}, found {item['number']}"
            )
        if not item["correct"] < len(item["options"]) <= 4:
            raise ValueError(f"{path.name} #{expected}: invalid options or answer key")

    if key and set(key) != {item["number"] for item in questions}:
        raise ValueError(f"{path.name}: answer key and question numbers differ")

    return {
        "id": subject_id,
        "name": subject_name,
        "source": path.name,
        "count": len(questions),
        "questions": questions,
    }


def main():
    subjects = [parse_pdf(SOURCE_DIR / filename, sid, name) for filename, sid, name in SUBJECTS]
    payload = {
        "version": 1,
        "total": sum(subject["count"] for subject in subjects),
        "subjects": subjects,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for subject in subjects:
        counts = {}
        for question in subject["questions"]:
            counts[len(question["options"])] = counts.get(len(question["options"]), 0) + 1
        print(f"{subject['name']}: {subject['count']} questions, answer counts {counts}")
    print(f"TOTAL: {payload['total']}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
