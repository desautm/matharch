import { compile, finite, namePattern, pathPattern } from "./expression.mjs";
import { imperialParts, parseNumber, roundDecimal, within } from "./math.mjs";

export const version = 1;
export const types = {
  integer: "Entier", decimal: "Décimal", fraction: "Fraction", mixed: "Nombre mixte",
  imperial: "Pieds-pouces-fraction", choice: "Choix multiple", fields: "Champs multiples",
};
export const variableTypes = {
  integer: "Entier aléatoire", decimal: "Décimal aléatoire", fraction: "Fraction aléatoire",
  numbers: "Liste de nombres", texts: "Liste de textes", constant: "Constante", objects: "Valeurs liées",
};
export const chapters = {
  "01": "Introduction au système impérial", "02": "Calculs de proportionnalité",
  "03": "Unités et facteurs de conversion", "04": "Échelles usuelles",
  "05": "Dimensions nominales et réelles", "06": "Aires et volumes de solides",
  "07": "Formule prismatoïdale", "08": "Pentes",
};
export const difficulties = ["Facile", "Intermédiaire", "Difficile"];
export const generators = { ruler: ["inches"], wall: ["brick", "air", "insulation", "stud", "gypsum"], roof: ["rise", "run"] };

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const numeric = value => typeof value === "number" && Number.isFinite(value);
const scalar = value => typeof value === "string" || numeric(value);
const record = value => value && typeof value === "object" && !Array.isArray(value);
const list = (value, limit = 100) => Array.isArray(value) && value.length <= limit;
const nonempty = value => typeof value === "string" && !!value.trim();
const date = value => typeof value === "string" && Number.isFinite(Date.parse(value));
const format = value => typeof value === "number" ? String(Number(value.toPrecision(14))).replace(".", ",") : String(value);

export function blank(id = "question") {
  const now = new Date().toISOString();
  return {
    schemaVersion: version, id, title: "", chapter: "01", topic: "", difficulty: "Facile",
    tags: [], description: "", statement: "", variables: [], calculatedVariables: [],
    constraints: [], answer: { type: "decimal", expected: "0" }, illustration: null,
    solution: "", points: 1, createdAt: now, updatedAt: now,
  };
}

function variableSampler(variable) {
  const { type, min, max, step = 1, decimals, denominator, values, value } = variable;
  const choose = items => () => items[Math.floor(Math.random() * items.length)];
  switch (type) {
    case "integer":
    case "decimal":
    case "fraction": {
      assert(type !== "decimal" || (Number.isInteger(decimals) && decimals >= 0 && decimals <= 10), "Nombre de décimales invalide.");
      assert(type !== "fraction" || (Number.isSafeInteger(denominator) && denominator > 0), "Dénominateur invalide.");
      const scale = type === "decimal" ? 10 ** decimals : 1;
      const low = Math.round(min * scale);
      const high = Math.round(max * scale);
      const onGrid = (real, grid) => Math.abs(real * scale - grid) <= Math.min(1e-6, Number.EPSILON * Math.abs(grid) * 2);
      assert(numeric(min) && numeric(max) && Number.isSafeInteger(low) && Number.isSafeInteger(high)
        && onGrid(min, low) && onGrid(max, high) && min <= max && Number.isSafeInteger(high - low + 1), "Intervalle invalide.");
      const stride = type === "integer" ? step : 1;
      assert(Number.isSafeInteger(stride) && stride > 0, "Pas invalide.");
      const count = Math.floor((high - low) / stride) + 1;
      return () => (low + Math.floor(Math.random() * count) * stride) / (type === "fraction" ? denominator : scale);
    }
    case "numbers":
    case "texts":
      assert(list(values) && values.length && values.every(type === "numbers" ? numeric : x => typeof x === "string"), "Liste de valeurs invalide ou vide.");
      return choose(values);
    case "constant":
      assert(scalar(value), "Constante invalide.");
      return () => value;
    case "objects": {
      assert(list(values) && values.length && values.every(record), "Liste de valeurs liées invalide ou vide.");
      const keys = Object.keys(values[0]);
      assert(keys.length && keys.length <= 30 && keys.every(key => namePattern.test(key)) && values.every(item =>
        Object.keys(item).length === keys.length && keys.every(key => Object.hasOwn(item, key) && scalar(item[key]))),
      "Les objets doivent partager les mêmes propriétés numériques ou textuelles.");
      return choose(values);
    }
    default: throw new Error("Type de variable inconnu.");
  }
}

export function prepare(model) {
  assert(record(model) && model.schemaVersion === version, "Version du modèle non prise en charge.");
  const { id, title, chapter, topic, difficulty, tags, description = "", statement, solution, points,
    variables, calculatedVariables, constraints, answer, illustration, createdAt, updatedAt } = model;
  assert(typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id), "Identifiant invalide.");
  assert([title, chapter, statement].every(nonempty), "Le titre, le chapitre et l’énoncé sont requis.");
  assert([topic, description, solution].every(x => typeof x === "string") && difficulties.includes(difficulty), "Informations générales invalides.");
  assert(list(tags) && tags.every(nonempty) && numeric(points) && points > 0 && date(createdAt) && date(updatedAt), "Mots-clés, pondération ou dates invalides.");
  assert(list(variables) && list(calculatedVariables) && list(constraints), "Les variables et les contraintes doivent être des listes.");
  const names = new Map();
  for (const variable of [...variables, ...calculatedVariables]) {
    assert(record(variable) && typeof variable.name === "string" && namePattern.test(variable.name) && !names.has(variable.name),
      "Nom de variable invalide ou en double : " + (variable?.name ?? ""));
    names.set(variable.name, variable);
  }
  function reference(path) {
    const [root, key] = path.split(".");
    const variable = names.get(root);
    const exists = variable && (variable.type === "objects"
      ? key && variable.values.every(item => Object.hasOwn(item, key)) : !key);
    assert(exists, "Variable inconnue : " + path);
    return root;
  }
  function expression(source) {
    const result = compile(source);
    for (const path of result.references) reference(path);
    return result;
  }
  function template(source) {
    assert(typeof source === "string" && source.length <= 20_000, "Le texte doit contenir au plus 20 000 caractères.");
    for (const match of source.matchAll(/\{([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\}/g)) {
      // Les groupes LaTeX utilisent des accolades. Un nom précédé d’une commande
      // ou placé dans un bloc mathématique peut désigner du texte LaTeX.
      const prefix = source.slice(0, match.index);
      const inMath = (prefix.match(/(?<!\\)\$/g)?.length ?? 0) % 2
        || prefix.lastIndexOf("\\(") > prefix.lastIndexOf("\\)")
        || prefix.lastIndexOf("\\[") > prefix.lastIndexOf("\\]");
      if (!inMath || names.has(match[1].split(".")[0])) reference(match[1]);
    }
    return lookup => source.replace(/\{([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\}/g,
      (whole, path) => names.has(path.split(".")[0]) && pathPattern.test(path) ? format(lookup(path)) : whole);
  }
  const samples = variables.map(variable => [variable.name, variableSampler(variable)]);
  const calculations = new Map(calculatedVariables.map(item => [item.name, expression(item.expression)]));
  const ordered = [];
  const visiting = new Set();
  const visited = new Set();
  function visit(name) {
    if (!calculations.has(name) || visited.has(name)) return;
    assert(!visiting.has(name), "Dépendance circulaire : " + name);
    visiting.add(name);
    const calculation = calculations.get(name);
    for (const path of calculation.references) visit(reference(path));
    visiting.delete(name);
    visited.add(name);
    ordered.push([name, calculation]);
  }
  for (const name of calculations.keys()) visit(name);
  const checks = constraints.map(expression);
  const prompt = template(statement);
  const detail = template(solution);
  assert(record(answer) && Object.hasOwn(types, answer.type), "Type de réponse invalide.");
  function field(definition, type, defaultPoints) {
    assert(record(definition), "Champ de réponse invalide.");
    const { label = "Réponse", unit = "", absolute = 1e-8, relative = 0,
      precision, points = defaultPoints, correct = "", incorrect = "", reduced = false, form = "equivalent" } = definition;
    assert([label, unit, correct, incorrect].every(x => typeof x === "string") &&
      [absolute, relative, points].every(x => numeric(x) && x >= 0) && points > 0, "Paramètres de correction invalides.");
    assert(typeof reduced === "boolean" && ["equivalent", "fraction", "mixed", "decimal", "integer"].includes(form), "Forme de réponse invalide.");
    assert(precision === undefined || (type === "imperial" ? [2, 4, 8, 16, 32].includes(precision)
      : Number.isInteger(precision) && precision >= 0 && precision <= 10), "Précision invalide.");
    const expected = expression(definition.expected);
    const good = template(correct);
    const bad = template(incorrect);
    return lookup => {
      let value = finite(expected.evaluate(lookup));
      if (type === "integer") assert(Number.isSafeInteger(value), "La réponse attendue doit être un entier.");
      if (type === "decimal" && precision !== undefined) {
        value = roundDecimal(value, precision);
      }
      return { type, label, unit, absolute, relative, precision, points, reduced, form,
        expected: type === "imperial" ? imperialParts(value, precision ?? 8) : value,
        correct: good(lookup), incorrect: bad(lookup) };
    };
  }
  let buildAnswer;
  if (answer.type === "choice") {
    assert(list(answer.options, 30) && answer.options.length >= 2 && answer.options.every(nonempty), "Saisissez au moins deux choix.");
    const options = answer.options.map(template);
    const makeField = field(answer, "choice", points);
    buildAnswer = lookup => {
      const result = makeField(lookup);
      result.options = options.map(option => option(lookup));
      assert(new Set(result.options.map(option => option.trim())).size === options.length, "Des choix sont identiques.");
      assert(Number.isInteger(result.expected) && result.expected >= 1 && result.expected <= options.length, "Indice de choix attendu hors limites.");
      return [result];
    };
  } else if (answer.type === "fields") {
    assert(list(answer.fields, 30) && answer.fields.length >= 2, "Saisissez au moins deux champs.");
    const fields = answer.fields.map(item => {
      assert(["integer", "decimal", "fraction", "mixed"].includes(item?.type), "Type de champ numérique invalide.");
      return field(item, item.type, points / answer.fields.length);
    });
    buildAnswer = lookup => fields.map(make => make(lookup));
  } else {
    const make = field(answer, answer.type, points);
    buildAnswer = lookup => [make(lookup)];
  }
  let draw = () => null;
  if (illustration !== null) {
    assert(record(illustration), "Illustration invalide.");
    const { type, data, generator, params, alt = "" } = illustration;
    assert(typeof alt === "string", "Texte alternatif invalide.");
    if (type === "generator") {
      assert(Object.hasOwn(generators, generator) && record(params), "Générateur graphique inconnu.");
      const bindings = generators[generator].map(key => [key, expression(params[key])]);
      draw = lookup => {
        const values = Object.fromEntries(bindings.map(([key, value]) => [key, finite(value.evaluate(lookup))]));
        assert(Object.values(values).every(value => value > 0 && value <= 1e6) &&
          (generator !== "ruler" || values.inches <= 6), "Paramètres graphiques hors limites.");
        return { type, generator, params: values, alt };
      };
    } else {
      assert(typeof data === "string" && data.length <= 1_500_000 && (
        type === "svg" ? /<svg(?:\s|>)/i.test(data) :
          type === "image" && /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]*={0,2}$/.test(data)
      ), "Image PNG, JPEG ou SVG invalide ou trop volumineuse.");
      draw = () => ({ type, data, alt });
    }
  }

  return () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const values = Object.create(null);
      const lookup = path => {
        const [root, key] = path.split(".");
        return key ? values[root][key] : values[root];
      };
      for (const [name, sample] of samples) values[name] = sample();
      for (const [name, calculation] of ordered) values[name] = finite(calculation.evaluate(lookup));
      if (!checks.every(check => {
        const result = check.evaluate(lookup);
        assert(typeof result === "boolean", "Une contrainte doit être une comparaison.");
        return result;
      })) continue;
      return { values, statement: prompt(lookup), solution: detail(lookup), answer: buildAnswer(lookup), illustration: draw(lookup) };
    }
    throw new Error("Aucune variante valide après 100 tentatives. Vérifiez les contraintes.");
  };
}

export function grade(instance, inputs) {
  const results = instance.answer.map((field, index) => {
    const raw = inputs[index];
    let valid = false;
    let ok = false;
    if (field.type === "choice") {
      const value = Number(raw);
      valid = Number.isInteger(value) && value >= 1 && value <= field.options.length;
      ok = value === field.expected;
    } else if (field.type === "imperial") {
      const parts = Array.isArray(raw) ? raw.map(parseNumber) : [];
      const [feet, inches, fraction] = parts;
      valid = parts.length === 3 && parts.every(Boolean) && feet.kind === "integer" && Number.isSafeInteger(feet.value) && feet.value >= 0
        && inches.kind === "integer" && inches.value >= 0 && inches.value <= 11
        && fraction.value >= 0 && fraction.value < 1;
      ok = valid && (!field.reduced || fraction.reduced)
        && (field.form === "equivalent" || fraction.kind === field.form || fraction.value === 0)
        && parts.every((part, i) => within(part.value, field.expected[i], i === 2 ? field.absolute : 0, i === 2 ? field.relative : 0));
    } else {
      const parsed = parseNumber(raw);
      valid = !!parsed;
      ok = valid && (field.type !== "integer" || Number.isSafeInteger(parsed.value))
        && (field.form === "equivalent" || parsed.kind === field.form) && (!field.reduced || parsed.reduced)
        && within(parsed.value, field.expected, field.absolute, field.relative);
    }
    return { valid, ok, points: ok ? field.points : 0, max: field.points,
      feedback: valid ? (ok ? field.correct : field.incorrect) : "Saisie invalide." };
  });
  return { valid: results.every(item => item.valid), ok: results.every(item => item.ok), results,
    points: results.reduce((sum, item) => sum + item.points, 0), max: results.reduce((sum, item) => sum + item.max, 0) };
}

export function readBank(payload) {
  let models = Array.isArray(payload) ? payload : [payload];
  if (record(payload) && Object.hasOwn(payload, "questions")) {
    assert(payload.schemaVersion === version, "Version de banque invalide.");
    models = payload.questions;
  }
  assert(list(models, 1000), "Format ou version de banque invalide.");
  for (const model of models) prepare(model);
  return models;
}
