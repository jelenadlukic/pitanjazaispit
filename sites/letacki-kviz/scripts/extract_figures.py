import json
import re
from pathlib import Path

import pdfplumber

from extract_questions import OUTPUT, SOURCE_DIR


# Figure numbers in left-to-right or top-to-bottom order on each PDF page.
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
DIST = OUTPUT.parent


def extract_assets(subject):
    folder = DIST / "figures" / subject["id"]
    folder.mkdir(parents=True, exist_ok=True)
    assets = {}
    with pdfplumber.open(SOURCE_DIR / subject["source"]) as pdf:
        for page_number, labels in FIGURES[subject["id"]].items():
            page = pdf.pages[page_number - 1]
            if subject["id"] == "meteorologija":
                # The symbols on page 28 share a row above the weather chart.
                images = sorted(page.images, key=lambda image: (image["top"] > 170, image["x0"]))
                if page_number == 27:
                    images.sort(key=lambda image: image["top"])
            else:
                images = sorted(page.images, key=lambda image: image["x0"])
            if len(images) != len(labels):
                raise ValueError(f"{subject['source']} page {page_number}: figure count mismatch")
            for label, image in zip(labels, images):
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
            if labels:
                references[question["id"]] = []
                for label in sorted(labels):
                    if label not in assets:
                        if question["id"] != "meteorologija-105" or label != 14:
                            raise ValueError(f"{question['id']}: missing figure {label}")
                        references[question["id"]].append({"label": "Slika PPL Meteo-14"})
                    else:
                        references[question["id"]].append(assets[label])
    (DIST / "figures.json").write_text(json.dumps(references, indent=2) + "\n", encoding="utf-8")
    print(f"Figure references: {len(references)}")


if __name__ == "__main__":
    main()
