export function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function optionsFor(question, random = Math.random) {
  return shuffle(question.options.map((text, index) => ({
    text,
    correct: index === question.correct,
  })), random);
}

export function recordAnswer(previous, correct) {
  return {
    attempts: (previous?.attempts ?? 0) + 1,
    correct: (previous?.correct ?? 0) + Number(correct),
    streak: correct ? (previous?.streak ?? 0) + 1 : 0,
  };
}

export function statistics(questions, progress) {
  const result = { total: questions.length, gradable: 0, explained: 0, seen: 0, mastered: 0, missed: 0, attempts: 0, correct: 0 };
  for (const question of questions) {
    if (question.explanation) result.explained++;
    if (question.explanation?.status === "disputed") continue;
    result.gradable++;
    const entry = progress[question.id];
    if (!entry) continue;
    result.seen++;
    result.attempts += entry.attempts;
    result.correct += entry.correct;
    if (entry.streak >= 2) result.mastered++;
    if (entry.streak === 0) result.missed++;
  }
  return result;
}

export function roundFor(questions, progress, mode, count = 20) {
  if (mode === "all") return shuffle(questions);
  if (mode === "missed") {
    return shuffle(questions.filter(q => q.explanation?.status !== "disputed" && progress[q.id]?.streak === 0)).slice(0, count);
  }
  if (mode === "mixed") return shuffle(questions).slice(0, count);

  const unseen = [];
  const missed = [];
  const onceCorrect = [];
  for (const question of questions) {
    if (question.explanation?.status === "disputed") continue;
    const entry = progress[question.id];
    if (!entry) unseen.push(question);
    else if (entry.streak === 0) missed.push(question);
    else if (entry.streak === 1) onceCorrect.push(question);
  }
  return [...shuffle(missed), ...shuffle(unseen), ...shuffle(onceCorrect)].slice(0, count);
}
