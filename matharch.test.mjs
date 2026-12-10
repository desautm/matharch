import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { blank, grade, prepare, readBank } from "./engine.mjs";
import { compile } from "./expression.mjs";
import { imperialParts, parseNumber, roundDecimal, within } from "./math.mjs";

const demos = JSON.parse(readFileSync(new URL("./demonstrations.json", import.meta.url), "utf8"));
const model = overrides => ({ ...blank("essai"), title: "Essai", statement: "Calculez.", ...overrides });

test("fractions équivalentes, nombres mixtes signés et décimales françaises", () => {
  assert.equal(parseNumber("1/2").value, parseNumber("2/4").value);
  assert.equal(parseNumber("3 1/2").value, parseNumber("7/2").value);
  assert.equal(parseNumber("-3 1/2").value, -3.5);
  assert.equal(parseNumber("3,5").value, parseNumber("3.5").value);
  for (const text of ["", "1/0", "2 3/2", "2,1.5", "4/2/1"]) assert.equal(parseNumber(text), null);
});

test("conversion impériale et retenues pour toutes les subdivisions", () => {
  for (const denominator of [2, 4, 8, 16, 32]) {
    assert.deepEqual(imperialParts(11 + (1 - 0.49 / denominator), denominator), [1, 0, 0]);
    assert.deepEqual(imperialParts(3 + (1 - 0.49 / denominator), denominator), [0, 4, 0]);
    assert.deepEqual(imperialParts(15 + 1 / denominator, denominator), [1, 3, 1 / denominator]);
  }
  const q = prepare(model({ answer: { type: "imperial", expected: "12*3.55", precision: 8 } }))();
  assert.deepEqual(q.answer[0].expected, [3, 6, 0.625]);
  assert.equal(grade(q, [["3", "6", "10/16"]]).ok, true);
  for (const parts of [["3.0", "6", "5/8"], ["2", "18", "5/8"], ["3", "6", "1"]]) {
    assert.equal(grade(q, [parts]).valid, false);
  }
});

test("tolérances, forme obligatoire et fraction irréductible", () => {
  assert.equal(roundDecimal(1.005, 2), 1.01);
  assert.equal(within(102, 100, 0, 0.02), true);
  assert.equal(within(102.1, 100, 1, 0.02), false);
  const q = prepare(model({ answer: { type: "fraction", expected: "1/2", reduced: true, form: "fraction" } }))();
  for (const text of ["2/4", "0,5"]) assert.equal(grade(q, [text]).ok, false);
  assert.equal(grade(q, ["1/2"]).ok, true);
});

test("variables liées et calculées, dépendances et substitution", () => {
  const create = prepare(model({
    statement: "{dimension.nom} · {aire}",
    variables: [{ name: "dimension", type: "objects", values: [{ nom: "A", x: 2 }] }],
    calculatedVariables: [{ name: "aire", expression: "dimension.x*y" }, { name: "y", expression: "1+2^3" }],
    constraints: ["aire > 0"],
    answer: { type: "integer", expected: "aire" },
  }));
  assert.equal(create().statement, "A · 18");
  assert.throws(() => prepare(model({ statement: "{inconnue}" })), /inconnue/);
  assert.throws(() => prepare(model({ calculatedVariables: [{ name: "a", expression: "b" },
    { name: "b", expression: "a" }] })), /circulaire/);
});

test("contraintes impossibles et calculs invalides", () => {
  assert.throws(prepare(model({ constraints: ["1 > 2"] })), /100 tentatives/);
  assert.throws(prepare(model({ answer: { type: "decimal", expected: "1/0" } })), /zéro/);
  assert.throws(prepare(model({ answer: { type: "decimal", expected: "sqrt(-1)" } })), /fini/);
  assert.throws(prepare(model({ answer: { type: "integer", expected: "3/2" } })), /entier/);
});

test("liste blanche, précédence et expressions invalides", () => {
  assert.equal(compile("-2^2 + 2^3^2 % 5").evaluate(), -2);
  assert.equal(compile("abs(-4) + floor(1.2) + ceil(1.2) + min(2,3) + max(2,3)").evaluate(), 12);
  assert.ok(Math.abs(compile("degrees(asin(sin(radians(30))))").evaluate() - 30) < 1e-8);
  for (const source of ["1+", "1 2", "sin(1,2)", "globalThis.alert(1)", "1; x", "constructor(1)", "Math.random()", "a[1]"]) {
    assert.throws(() => compile(source));
  }
});

test("correction indépendante, crédit partiel et choix unique", () => {
  const q = prepare(model({ points: 5, answer: { type: "fields", fields: [
    { type: "decimal", expected: "1.25", points: 2 },
    { type: "integer", expected: 4, points: 3 },
  ] } }))();
  assert.equal(grade(q, ["1,25", "3"]).points, 2);
  assert.equal(grade(q, ["1,25", "4"]).points, 5);
  const choice = prepare(model({ answer: { type: "choice", options: ["A", "B"], expected: 2 } }))();
  assert.equal(grade(choice, ["2"]).ok, true);
  assert.throws(prepare(model({ answer: { type: "choice", options: ["A", "A"], expected: 1 } })), /identiques/);
});

test("validation JSON et aller-retour des cinq modèles sur 100 variantes", () => {
  for (const invalid of [null, {}, { schemaVersion: 2, questions: [] }, { ...model(), schemaVersion: 2 }]) {
    assert.throws(() => readBank(invalid));
  }
  const bank = readBank(JSON.parse(JSON.stringify(demos)));
  assert.equal(bank.length, 5);
  assert.throws(() => prepare(model({ variables: [{ name: "x", type: "integer", min: 8, max: 1 }] })), /Intervalle/);
  for (const question of bank) {
    const create = prepare(question);
    for (let index = 0; index < 100; index++) {
      const instance = create();
      const correct = instance.answer.map(field => Array.isArray(field.expected)
        ? field.expected.map(String) : String(field.expected));
      assert.equal(grade(instance, correct).ok, true, question.id);
    }
  }
});

test("les dix générateurs 0.1 fonctionnent par leur navigation et leur formulaire", () => {
  const saved = new Map([["matharch-stats", JSON.stringify({ 0: { n: 2, c: 1 } })]]);
  const node = () => ({
    children: [], classList: { toggle() {} }, append(value) { this.children.push(value); },
    replaceChildren(...values) { this.children = values; },
  });
  const page = new Map();
  const get = id => {
    if (!page.has(id)) page.set(id, node());
    return page.get(id);
  };
  const context = {
    document: { getElementById: get, createElement: node },
    localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) },
    window: {}, confirm: () => true,
  };
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  runInNewContext(app, context);
  assert.equal(get("nav").children.length, 10);
  assert.match(get("stats").textContent, /50/);
  get("nav").children.forEach((control, index) => {
    for (let i = 0; i < 100; i++) {
      control.onclick();
      const generated = runInNewContext("q", context);
      assert.ok(generated.prompt && generated.solution && generated.values.every(Number.isFinite));
      assert.equal(get("fields").children.length, generated.values.length);
      assert.equal(Boolean(generated.drawing), [0, 8, 9].includes(index));
      generated.values.forEach((value, field) => { get("a" + field).value = value.toFixed(12); });
      get("form").onsubmit({ preventDefault() {} });
      assert.match(get("feedback").textContent, /Bonne/);
      get("show").onclick();
      assert.equal(get("solution").textContent, generated.solution);
    }
  });
  assert.equal(JSON.parse(saved.get("matharch-stats"))[0].n, 102);
});
