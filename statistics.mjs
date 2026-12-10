function totals(rows) {
  const timed = rows.filter(row => Number.isFinite(row.duration_seconds));
  const correct = rows.filter(row => row.correct).length;
  return {
    count: rows.length, correct, rate: rows.length ? correct / rows.length : null,
    averageSeconds: timed.length ? timed.reduce((sum, row) => sum + row.duration_seconds, 0) / timed.length : null,
  };
}

export function summarizeAttempts(rows) {
  const sorted = [...rows].sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
  function group(key, label) {
    const groups = new Map();
    for (const row of sorted) {
      const id = key(row);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    return [...groups.values()].map(items => ({ label: label(items[0]), ...totals(items) }));
  }
  return {
    ...totals(sorted), recent: sorted.slice(0, 20),
    chapters: group(row => row.chapter, row => row.chapter),
    questions: group(row => row.question_id, row => row.title),
    days: group(row => row.submitted_at.slice(0, 10), row => row.submitted_at.slice(0, 10)).reverse(),
  };
}
