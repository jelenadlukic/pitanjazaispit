import json
import re
from itertools import permutations
from pathlib import Path

import pdfplumber

from extract_questions import OUTPUT, SOURCE_DIR


# Expected figure numbers on each PDF page.
FIGURES = {
    "vazduhoplov": {7: [1, 2], 8: [3, 4], 9: [5, 6], 10: [7]},
    "performanse": {6: [1]},
    "meteorologija": {27: [1, 2], 28: [4, 6, 15, 10], 29: [5]},
    "navigacija": {7: [1, 2], 8: [3, 4]},
    "procedure": {14: [1]},
    "teorija-letenja": {
        8: [1, 3], 9: [4, 5], 10: [6, 7], 11: [19, 8, 15],
        12: [17, 16, 18, 9], 13: [10, 11], 14: [12, 13, 14],
    },
    "komunikacije": {23: [1]},
}

FIGURE_REF = re.compile(r"(?:sl(?:ik|ic)\w+\s+br\.?\s*|PPL\s+(?:Meteo|Kom)-)(\d+)", re.I)
CAPTION = r"Slika\s+(?:br\.?\s*|PPL\s+(?:Meteo|Kom)-)(\d+)"
DIST = OUTPUT.parent


def pair_captions(page, labels):
    captions = page.search(CAPTION, x_tolerance=1, y_tolerance=3, case=False)
    if sorted(int(item["groups"][0]) for item in captions) != sorted(labels):
        raise ValueError("PDF captions do not match the expected figure numbers")
    if len(page.images) != len(captions):
        raise ValueError("PDF image count differs from the number of captions")

    def distance(pair):
        caption, picture = pair
        caption_x = (caption["x0"] + caption["x1"]) / 2
        outside = max(picture["x0"] - caption_x, caption_x - picture["x1"], 0)
        return abs(caption["top"] - picture["bottom"]) + outside

    aligned = min(permutations(page.images), key=lambda images: sum(map(distance, zip(captions, images))))
    return [(int(caption["groups"][0]), picture) for caption, picture in zip(captions, aligned)]


def extract_assets(subject):
    folder = DIST / "figures" / subject["id"]
    folder.mkdir(parents=True, exist_ok=True)
    assets = {}
    with pdfplumber.open(SOURCE_DIR / subject["source"]) as pdf:
        for page_number, labels in FIGURES[subject["id"]].items():
            page = pdf.pages[page_number - 1]
            for label, image in pair_captions(page, labels):
                bounds = (image["x0"], image["top"], image["x1"], image["bottom"])
                path = folder / f"{label}.png"
                page.crop(bounds).to_image(resolution=180, antialias=True).save(path)
                assets[label] = {"label": f"Slika {label}", "path": path.relative_to(DIST).as_posix()}
    return assets


def main():
    data = json.loads(OUTPUT.read_text(encoding="utf-8"))
    references = {}
    for subject in data["subjects"]:
        if subject["id"] not in FIGURES:
            continue
        assets = extract_assets(subject)
        for question in subject["questions"]:
            labels = {int(value) for value in FIGURE_REF.findall(question["question"])}
            if question["id"] == "performanse-21":
                labels.add(1)
            if labels:
                references[question["id"]] = []
                for label in sorted(labels):
                    if label not in assets:
                        if question["id"] != "meteorologija-105" or label != 14:
                            raise ValueError(f"{question['id']}: missing figure {label}")
                        references[question["id"]].append({
                            "label": "Slika PPL Meteo-5 (oznaka ciklona)",
                            "path": assets[5]["path"],
                        })
                    else:
                        references[question["id"]].append(assets[label])
    (DIST / "figures.json").write_text(json.dumps(references, indent=2) + "\n", encoding="utf-8")
    print(f"Figure references: {len(references)}")


if __name__ == "__main__":
    main()
