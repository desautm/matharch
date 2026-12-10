// Exécuter contre un projet de test et des comptes exclusivement fictifs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { validConfiguration } from "../../supabase-client.mjs";

const url = process.env.MATHARCH_TEST_URL;
const key = process.env.MATHARCH_TEST_PUBLIC_KEY;
if (!url || !key || !validConfiguration({ url, publicKey: key })) throw new Error("Configuration de test manquante.");
const root = url.replace(/\/$/, "");
const demo = JSON.parse(await readFile(new URL("../../demonstrations.json", import.meta.url), "utf8")).questions[0];

async function request(path, { token, method = "GET", body, headers = {}, expected = [200] } = {}) {
  const response = await fetch(root + path, {
    method,
    headers: { apikey: key, "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...headers },
    body: body instanceof Uint8Array ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(expected.includes(response.status), method + " " + path.split("?")[0] + " · statut " + response.status);
  const raw = await response.text();
  return raw ? JSON.parse(raw) : null;
}
const rpc = (token, name, body, expected = [200]) =>
  request("/rest/v1/rpc/" + name, { token, method: "POST", body, expected });
const get = (token, path) => request("/rest/v1/" + path, { token });

async function login(name) {
  const email = process.env["MATHARCH_" + name + "_EMAIL"];
  const password = process.env["MATHARCH_" + name + "_PASSWORD"];
  if (!email || !password) throw new Error("Identifiants fictifs manquants pour " + name);
  const data = await request("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
  return { id: data.user.id, token: data.access_token };
}
const [teacher, other, student, second] = await Promise.all(["T1", "T2", "S1", "S2"].map(login));
assert.equal(new Set([teacher.id, other.id, student.id, second.id]).size, 4);
assert.equal((await get(teacher.token, "profiles?select=role"))[0]?.role, "teacher");
assert.equal((await get(other.token, "profiles?select=role"))[0]?.role, "teacher");
assert.equal((await get(student.token, "profiles?select=role"))[0]?.role, "student");
await request("/rest/v1/profiles?id=eq." + student.id, { token: student.token, method: "PATCH", body: { role: "admin" }, expected: [403] });

const [course] = await request("/rest/v1/courses", { token: teacher.token, method: "POST", headers: { Prefer: "return=representation" },
  body: { code: "TEST-" + randomUUID(), title: "Cours API fictif" }, expected: [201] });
const target = randomUUID();
const path = teacher.id + "/" + target + "/" + randomUUID() + ".png";
const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQZkAAAAASUVORK5CYII=", "base64"));
await request("/storage/v1/object/matharch-illustrations/" + path, { token: teacher.token, method: "POST", body: png,
  headers: { "Content-Type": "image/png" }, expected: [200, 201] });
const save = { target, course: course.id, expected: null, model: demo, source_id: null, asset_path: null, asset_mime: null };
const first = await rpc(teacher.token, "ma_save_question", save);
const change = (token, expected, previous_status, previous_publication, action, statuses = [200, 204]) =>
  rpc(token, "ma_set_status", { target, expected, previous_status, previous_publication, action }, statuses);
await change(teacher.token, first, "draft", null, "publish");
const privateModel = { ...demo, title: "Version privée", illustration: { type: "image",
  data: "data:image/png;base64," + Buffer.from(png).toString("base64"), alt: "Pixel de test" } };
const draft = await rpc(teacher.token, "ma_save_question", { ...save, expected: first, model: privateModel,
  asset_path: path, asset_mime: "image/png" });
assert.notEqual(draft, first);
await change(other.token, draft, "published", first, "archive", [403]);
assert.deepEqual(await get(student.token, "question_versions?id=eq." + draft), []);
assert.equal((await rpc(student.token, "ma_catalog", {})).find(row => row.question_id === target)?.version_id, first);
const sign = "/storage/v1/object/sign/matharch-illustrations/" + path;
await request(sign, { token: student.token, method: "POST", body: { expiresIn: 60 }, expected: [400, 403, 404] });
await request(sign, { token: teacher.token, method: "POST", body: { expiresIn: 60 } });
const submission = { attempt: randomUUID(), target: first, variables: {}, answers: ["1"], earned: 1, possible: 1, all_correct: true, seconds: 2 };
await rpc(student.token, "ma_record_attempt", submission);
await rpc(student.token, "ma_record_attempt", submission);
assert.equal((await get(student.token, "attempts?id=eq." + submission.attempt)).length, 1);
assert.deepEqual(await get(second.token, "attempts?id=eq." + submission.attempt), []);
assert.deepEqual(await get(teacher.token, "attempts?id=eq." + submission.attempt), []);
await request("/rest/v1/attempts", { token: student.token, method: "POST", body: { id: randomUUID() }, expected: [403] });
await change(teacher.token, draft, "published", first, "unpublish");
assert.equal((await rpc(student.token, "ma_catalog", {})).some(row => row.question_id === target), false);
await change(teacher.token, draft, "private", null, "archive");
console.log("Permissions REST et Storage vérifiées avec quatre comptes fictifs.");
