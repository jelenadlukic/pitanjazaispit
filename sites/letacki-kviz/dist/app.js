import { optionsFor, recordAnswer, roundFor, statistics } from "./quiz.js";
import { explanationFor } from "./explanations.js";

const app = document.querySelector("#app");
const storageKey = "letacki-kviz-progress-v1";
const letters = "ABCD";
const progress = loadProgress();
let subjects;
let all;
let figures = {};
let session;
let storageWarning = false;

function loadProgress() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || {};
  } catch {
    return {};
  }
}

function el(tag, className = "", text = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(label, action, secondary = false) {
  const b = el("button", secondary ? "btn secondary" : "btn", label);
  b.type = "button";
  b.addEventListener("click", action);
  return b;
}

function setView(view, focus = true) {
  app.replaceChildren(view);
  app.setAttribute("aria-busy", "false");
  if (focus) {
    const heading = view.querySelector("h1, h2");
    heading.tabIndex = -1;
    heading.focus();
    window.scrollTo(0, 0);
  }
}

function meter(value, total, label) {
  const bar = el("progress");
  bar.value = value;
  bar.max = Math.max(1, total);
  bar.setAttribute("aria-label", label);
  return bar;
}

function accuracy(stats) {
  return stats.attempts ? `${Math.round(100 * stats.correct / stats.attempts)}%` : "—";
}

function dashboard(focus = true) {
  session = null;
  const total = statistics(all.questions, progress);
  const view = el("div");
  const hero = el("section", "hero");
  const metrics = el("div", "metrics");
  for (const [value, label] of [
    [`${total.seen} / ${total.gradable}`, "Prošla si"],
    [`${total.mastered} / ${total.gradable}`, "Savladano"],
    [accuracy(total), "Tačnost"],
  ]) {
    const metric = el("div", "metric");
    metric.append(el("strong", "", value), el("span", "", label));
    metrics.append(metric);
  }
  const actions = el("div", "row");
  actions.append(button("Vežbaj sve oblasti", () => setup(all)));
  hero.append(
    el("h1", "", "Teorijski letački ispit"),
    el("p", "", `${total.total} pitanja u ${subjects.size} oblasti. Izaberi kratku rundu ili prolazak kroz sva pitanja.`),
    metrics,
    actions,
  );
  if (total.gradable !== total.total) {
    hero.append(el("p", "", `Sporna pitanja bez ocene: ${total.total - total.gradable}.`));
  }
  const head = el("div", "section-head");
  head.append(
    el("h2", "", "Oblasti"),
    el("p", "muted", "Pitanje je savladano kada na njega odgovoriš tačno dva puta zaredom."),
  );
  const grid = el("div", "grid");
  for (const subject of subjects.values()) {
    const stats = statistics(subject.questions, progress);
    const card = el("article", "subject");
    const title = el("h3");
    const opener = button(subject.name, () => setup(subject));
    opener.className = "subject-button";
    title.append(opener);
    card.append(
      title,
      meter(stats.mastered, stats.gradable, `Savladano pitanja u oblasti ${subject.name}`),
      el("small", "", `Savladano ${stats.mastered}/${stats.gradable} · Prošla si ${stats.seen}/${stats.gradable}`),
      el("small", "", `Tačnost ${accuracy(stats)} · Poslednji put netačno ${stats.missed}`),
    );
    grid.append(card);
  }
  view.append(hero, head, grid);
  setView(view, focus);
}

function layout(back, backLabel) {
  const view = el("div", "flow");
  view.append(button(backLabel, back, true));
  const panel = el("section", "panel");
  view.append(panel);
  return { view, panel };
}

function setup(subject) {
  session = null;
  const stats = statistics(subject.questions, progress);
  const { view, panel } = layout(dashboard, "Sve oblasti");
  const title = el("h2", "quiz-title", subject.name);
  const details = el("p", "setup-stats", `Prošla si ${stats.seen}/${stats.gradable} · Savladano ${stats.mastered}/${stats.gradable} · Tačnost ${accuracy(stats)}`);
  const actions = el("div", "row");
  const learn = button("Nastavi učenje", () => start(subject, "learn"));
  learn.disabled = stats.mastered === stats.gradable;
  const missed = button(`Ponovi greške (${stats.missed})`, () => start(subject, "missed"), true);
  missed.disabled = stats.missed === 0;
  actions.append(
    learn,
    missed,
    button("Nasumična runda", () => start(subject, "mixed"), true),
    button(`Sva pitanja (${stats.total})`, () => start(subject, "all"), true),
  );
  panel.append(title, details, meter(stats.mastered, stats.gradable, "Savladana pitanja"), actions);
  panel.append(
    el("p", "muted", "Kratke runde imaju do 20 pitanja. „Sva pitanja“ prikazuje svako pitanje po jednom, nasumičnim redom."),
    el("p", "muted", `Objašnjenja za ${stats.explained} od ${stats.total} pitanja.`),
  );
  if (stats.gradable !== stats.total) {
    panel.append(el("p", "muted", `Pitanja sa spornim odgovorom (${stats.total - stats.gradable}) prikazuju se bez ocenjivanja.`));
  }
  setView(view);
}

function start(subject, mode) {
  const queue = roundFor(subject.questions, progress, mode);
  if (!queue.length) return setup(subject);
  beginRound(subject, mode, queue);
}

function beginRound(subject, mode, queue) {
  session = { subject, mode, queue, index: 0, correct: 0, revealed: 0, disputed: 0, wrong: [], controls: [] };
  showQuestion();
}

function explanationPanel(question) {
  const explanation = question.explanation;
  const block = el("aside", "explanation");
  block.hidden = true;
  if (!explanation) {
    block.append(el("p", "muted", "Za ovo pitanje dodatno objašnjenje još nije provereno."));
    return block;
  }
  const heading = {
    verified: "Zašto je ovo tačno",
    context: "Kako da protumačiš odgovor",
    disputed: "Neslaganje sa ključem",
  };
  block.classList.toggle("notice", explanation.status !== "verified");
  const reference = el("a", "", explanation.source[0]);
  reference.href = explanation.source[1];
  reference.target = "_blank";
  reference.rel = "noopener noreferrer";
  block.append(el("h3", "", heading[explanation.status]), el("p", "", explanation.text), reference);
  return block;
}

function showQuestion() {
  const { subject, queue, index } = session;
  const question = queue[index];
  const disputed = question.explanation?.status === "disputed";
  const options = optionsFor(question);
  const correctIndex = options.findIndex(option => option.correct);
  const { view, panel } = layout(() => setup(subject), "Pregled oblasti");
  const meta = el("div", "quiz-meta");
  meta.append(
    el("span", "", `${subjects.get(question.subject).name} · br. ${question.number}`),
    el("span", "", `U rundi ${index + 1}/${queue.length}`),
  );
  const answers = el("div", "answers");
  const feedback = el("p", "feedback");
  feedback.setAttribute("role", "status");
  const explanation = explanationPanel(question);
  const next = button(index + 1 === queue.length ? "Prikaži rezultat" : "Sledeće pitanje", () => {
    session.index++;
    if (session.index < queue.length) showQuestion();
    else finish();
  });
  next.disabled = true;
  const reveal = button(disputed ? "Prikaži objašnjenje" : "Prikaži tačan odgovor", () => grade(null), true);
  const actions = el("div", "row");
  actions.append(reveal, next);

  function grade(choice) {
    if (!next.disabled) return;
    const revealed = choice === null;
    const correct = choice === correctIndex;
    for (const control of controls) control.disabled = true;
    const verified = question.explanation?.status === "verified";
    const answerLabel = verified ? "Tačan odgovor" : "Odgovor iz zbirke";
    controls[correctIndex].classList.add(disputed ? "disputed" : "correct");
    controls[correctIndex].append(el("span", "answer-text", answerLabel));
    if (disputed) {
      session.disputed++;
    } else if (revealed) {
      session.revealed++;
    } else {
      session.correct += Number(correct);
      if (!correct) {
        controls[choice].classList.add("wrong");
        controls[choice].append(el("span", "answer-text", "Tvoj odgovor"));
        session.wrong.push(question);
      }
      progress[question.id] = recordAnswer(progress[question.id], correct);
      try {
        localStorage.setItem(storageKey, JSON.stringify(progress));
      } catch {
        storageWarning = true;
      }
    }
    feedback.classList.toggle("error", !disputed && !correct && !revealed);
    const prefix = correct && !disputed ? (verified ? "Tačno! " : "Poklapa se sa ključem. ") : "";
    feedback.textContent = `${prefix}${answerLabel}: ${letters[correctIndex]} — ${options[correctIndex].text}`;
    if (disputed) feedback.textContent += " Ovo pitanje se ne ocenjuje.";
    else if (revealed) feedback.textContent += " Otkrivanje se ne računa kao pokušaj.";
    if (storageWarning) feedback.textContent += " Pregledač trenutno ne može da sačuva napredak.";
    reveal.disabled = true;
    next.disabled = false;
    explanation.hidden = false;
    next.focus({ preventScroll: true });
  }

  const controls = options.map((option, choice) => {
    const b = el("button", "answer");
    b.type = "button";
    b.append(el("span", "letter", letters[choice]), el("span", "answer-text", option.text));
    b.addEventListener("click", () => grade(choice));
    return b;
  });
  answers.append(...controls);
  panel.append(meta, meter(index, queue.length, "Napredak kroz rundu"), el("h2", "quiz-title", question.question));
  const related = figures[question.id];
  if (related?.length) {
    const gallery = el("div", "figures");
    for (const figure of related) {
      if (!figure.path) {
        gallery.append(el("p", "muted", `${figure.label} nedostaje u izvornom PDF-u. Opis karte je u pitanju.`));
        continue;
      }
      const link = el("a");
      link.href = figure.path;
      link.target = "_blank";
      link.rel = "noopener";
      const image = el("img");
      image.src = figure.path;
      image.alt = `${figure.label} — otvori za uvećanje`;
      link.append(image);
      gallery.append(link);
    }
    panel.append(gallery);
  }
  panel.append(answers, feedback, explanation, actions);
  session.controls = controls;
  setView(view);
}

function finish() {
  const { subject, mode, queue, correct, revealed, disputed, wrong } = session;
  session = null;
  const { view, panel } = layout(() => setup(subject), "Pregled oblasti");
  const actions = el("div", "row");
  actions.append(button("Nova runda", () => start(subject, mode), true));
  if (wrong.length) {
    actions.prepend(button("Ponovi greške iz runde", () => beginRound(subject, mode, roundFor(wrong, progress, "all"))));
  }
  const attempted = queue.length - revealed - disputed;
  const result = attempted ? `Tačno ${correct} od ${attempted} · ${Math.round(100 * correct / attempted)}%` : "Nema ocenjenih odgovora u ovoj rundi.";
  panel.append(
    el("h2", "quiz-title", "Rezultat runde"),
    el("p", "", result),
    actions,
  );
  if (revealed) panel.insertBefore(el("p", "muted", `Otkriveni odgovori: ${revealed}`), actions);
  if (disputed) panel.insertBefore(el("p", "muted", `Sporna pitanja bez ocene: ${disputed}`), actions);
  setView(view);
}

document.addEventListener("keydown", event => {
  if (!session || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const index = /^[1-4]$/.test(event.key) ? Number(event.key) - 1 : letters.indexOf(event.key.toUpperCase());
  const control = session.controls[index];
  if (control && !control.disabled) {
    event.preventDefault();
    control.click();
  }
});

async function load() {
  const response = await fetch("questions.json");
  if (!response.ok) throw new Error("Baza pitanja nije dostupna.");
  const data = await response.json();
  for (const subject of data.subjects) {
    for (const question of subject.questions) question.explanation = explanationFor(question);
  }
  subjects = new Map(data.subjects.map(subject => [subject.id, subject]));
  all = { id: "all", name: "Sve oblasti", questions: data.subjects.flatMap(subject => subject.questions) };
  try {
    const figureResponse = await fetch("figures.json");
    if (figureResponse.ok) figures = await figureResponse.json();
  } catch {
    // The quiz is still usable when a figure asset is unavailable.
  }
  dashboard(false);
}

load().catch(() => {
  app.setAttribute("aria-busy", "false");
  const message = el("p", "", "Pitanja se nisu učitala. Osveži stranicu da pokušaš ponovo.");
  message.setAttribute("role", "alert");
  app.replaceChildren(message);
});
