# Letački kviz

Web-aplikacija za vežbanje teorijskog letačkog ispita. Statički sajt je u direktorijumu `dist`.

## Lokalno pokretanje

Iz ovog direktorijuma pokreni `python -m http.server 8000 --directory dist` i otvori [localhost:8000](http://localhost:8000).

- `dist/app.js` prikazuje oblasti, kviz i statistiku.
- `dist/quiz.js` meša pitanja i odgovore, formira runde i računa napredak.
- `dist/questions.json` sadrži pitanja, originalne brojeve i tačne odgovore.
- `dist/explanations-data.js` sadrži objašnjenja uparena po oblasti i originalnom broju pitanja, a `dist/explanations.js` definiše izvore. Stavke označene kao sporne prikazuju ključ zbirke i objašnjenje, bez bodovanja.
- `dist/style.css` i `dist/index.html` određuju izgled i strukturu.

Napredak se čuva u lokalnom skladištu pregledača. Pitanje se računa kao savladano posle dva uzastopna tačna odgovora.

## Osvežavanje baze

Odavde, sa instaliranim `pdfplumber`, pokreni `python scripts/extract_questions.py` pa `python scripts/extract_figures.py`. Skripte čitaju PDF-ove iz direktorijuma `literatura` u korenu radnog prostora.
