import test from "node:test";
import assert from "node:assert/strict";
import { blank } from "./engine.mjs";
import { localRepository } from "./local-repository.mjs";
import { migrationPlan, result, supabaseRepository } from "./supabase-repository.mjs";
import { validConfiguration } from "./supabase-client.mjs";
import { summarizeAttempts } from "./statistics.mjs";

const model = { ...blank("locale"), title: "Calcul", statement: "2 + 2", answer: { type: "integer", expected: "4" } };

test("mode local : relit la banque historique, conserve les préférences de banque et les statistiques", () => {
  const values = new Map([["matharch-bank-v1", JSON.stringify([model])]]);
  const storage = { getItem: key => values.get(key), setItem: (key, val) => values.set(key, val), removeItem: key => values.delete(key) };
  const local = localRepository(storage);
  assert.deepEqual(local.loadBank(), { questions: [model], excluded: [] });
  local.saveBank([model], ["demo-1"]);
  local.saveStatistics({ locale: { n: 2, c: 1 } });
  const reopening = localRepository(storage);
  assert.deepEqual(reopening.loadBank(), { questions: [model], excluded: ["demo-1"] });
  assert.deepEqual(reopening.loadStatistics(), { locale: { n: 2, c: 1 } });
  reopening.resetStatistics();
  assert.deepEqual(reopening.loadStatistics(), {});
});

test("migration : conflit signalé pour un identifiant déjà importé, même si la question est archivée", () => {
  const local = [model, { ...model, id: "nouvelle" }];
  const archived = { id: "remote", local_id: "locale", archived_at: "2026-12-10" };
  const plan = migrationPlan(local, [archived]);
  assert.equal(plan[0].existing, archived);
  assert.equal(plan[1].existing, undefined);
  assert.equal(plan[0].model.id, "locale");
});

test("configuration publique et erreurs traduites", () => {
  assert.equal(validConfiguration({ url: "", publicKey: "" }), false);
  assert.equal(validConfiguration({ url: "https://example.supabase.co", publicKey: "sb_publishable_exemple" }), true);
  assert.throws(() => validConfiguration({ url: "https://example.supabase.co", publicKey: "sb_secret_exemple" }), /publique/);
  assert.throws(() => validConfiguration({ url: "https://example.supabase.co/extra", publicKey: "sb_publishable_exemple" }), /URL/);
  assert.throws(() => result({ error: { code: "40001" } }), /Conflit/);
  assert.throws(() => result({ status: 0, error: { message: "Failed to fetch" } }), /interrompue/);
});

test("adaptateur : validation, version attendue, publication et conflit", async () => {
  const calls = [];
  const client = {
    storage: { from: () => ({}) },
    rpc: async (name, args) => {
      calls.push({ name, args });
      return args.expected === "obsolète" ? { error: { code: "40001" } } : { data: "nouvelle-version" };
    },
  };
  const repo = supabaseRepository(client, "acteur");
  await assert.rejects(repo.save({ course: "cours", model: { ...model, statement: "" } }), /requis/);
  assert.equal(calls.length, 0);
  await repo.save({ id: "uuid", course: "cours", sourceId: "locale", model });
  assert.equal(calls[0].args.source_id, "locale");
  assert.equal(calls[0].args.expected, null);
  await repo.save({ id: "uuid", course: "cours", expected: "v1", model });
  assert.equal(calls[1].args.expected, "v1");
  await assert.rejects(repo.save({ id: "uuid", course: "cours", expected: "obsolète", model }), /Conflit/);
  await repo.status({ id: "uuid", current_version_id: "v2", status: "draft", published_version_id: null }, "publish");
  await repo.status({ id: "uuid", current_version_id: "v2", status: "published", published_version_id: "v2" }, "unpublish");
  assert.deepEqual(calls.slice(-2).map(call => [call.name, call.args.action, call.args.previous_status]),
    [["ma_set_status", "publish", "draft"], ["ma_set_status", "unpublish", "published"]]);
});

test("une nouvelle demande réseau réutilise le même identifiant de tentative", async () => {
  const sent = [];
  const repo = supabaseRepository({
    storage: { from: () => ({}) },
    rpc: async (_name, values) => {
      sent.push(values);
      return sent.length === 1 ? { status: 0, error: { message: "Network unavailable" } } : { data: values.attempt };
    },
  }, "élève");
  const submission = { id: "tentative", variables: { a: 2 }, inputs: ["4"], score: 1, max: 1, correct: true, seconds: 10 };
  await assert.rejects(repo.attempt("v1", submission), /interrompue/);
  assert.equal(await repo.attempt("v1", submission), "tentative");
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(Object.hasOwn(sent[0], "student_id"), false);
});

test("statistiques : chapitres, modèles à travers les versions, taux et temps manquants", () => {
  const rows = [
    { question_id: "q", title: "Nouveau titre", chapter: "01", correct: true, duration_seconds: 10, submitted_at: "2026-12-10T00:00:00Z" },
    { question_id: "q", title: "Ancien titre", chapter: "01", correct: false, duration_seconds: null, submitted_at: "2026-12-09T00:00:00Z" },
    { question_id: "r", title: "Autre question", chapter: "08", correct: true, duration_seconds: 20, submitted_at: "2026-12-10T01:00:00Z" },
  ];
  const summary = summarizeAttempts(rows);
  assert.equal(summary.count, 3);
  assert.equal(summary.rate, 2 / 3);
  assert.equal(summary.averageSeconds, 15);
  assert.equal(summary.questions.find(question => question.label === "Nouveau titre").count, 2);
  assert.equal(summary.chapters.find(chapter => chapter.label === "01").rate, 0.5);
  assert.equal(summary.days[0].label, "2026-12-09");
  assert.equal(summary.recent[0], rows[2]);
  assert.equal(summarizeAttempts([]).rate, null);
});
