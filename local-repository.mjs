import { readBank, version } from "./engine.mjs";

export function localRepository(storage) {
  const bankKey = "matharch-bank-v1";
  const statsKey = "matharch-custom-stats-v1";
  const read = (key, fallback) => JSON.parse(storage.getItem(key) ?? JSON.stringify(fallback));
  return {
    loadBank() {
      const data = read(bankKey, []);
      return { questions: readBank(data), excluded: Array.isArray(data.excluded) ?
        data.excluded.filter(id => typeof id === "string") : [] };
    },
    saveBank(questions, excluded) {
      storage.setItem(bankKey, JSON.stringify({ schemaVersion: version, questions, excluded }));
    },
    loadStatistics: () => read(statsKey, {}),
    saveStatistics: stats => storage.setItem(statsKey, JSON.stringify(stats)),
    resetStatistics: () => storage.removeItem(statsKey),
  };
}
