import { blank, chapters, difficulties, prepare, readBank, types, version } from "./engine.mjs";
import { editor } from "./editor.mjs";
import { button, element, practice, testVariants } from "./practice.mjs";
import { sanitizeSVG } from "./visuals.mjs";

const bankKey = "matharch-bank-v1";
const statsKey = "matharch-custom-stats-v1";
const modeKey = "matharch-space-v1";
const original = window.matharchOriginal;
const builtins = original.map(([chapter, title, generate], index) => ({
  id: "integree-" + (index + 1), chapter, title, difficulty: "Facile", origin: "Intégrée",
  answer: { type: index === 3 || index === 4 ? "imperial" : index <= 2 || index === 8 ? "fraction" : "decimal" },
  legacy: () => {
    const q = generate();
    return { statement: q.prompt, solution: q.solution, legacyDrawing: q.drawing,
      answer: q.values.map((expected, i) => ({
        expected, label: q.labels[i], type: "decimal", form: "equivalent", absolute: q.tol, points: 1,
      })) };
  },
}));

const status = element("p", { className: "ma-message" });
status.setAttribute("role", "status");
const student = document.querySelector("main");
const legacyArticle = student.querySelector("article");
const custom = element("article", { hidden: true, id: "ma-practice" });
student.append(custom);
const teacher = element("main", { id: "ma-teacher", hidden: true });
const teacherContent = element("article");
teacher.append(teacherContent);
const tabs = element("nav", { id: "ma-tabs" });
tabs.setAttribute("aria-label", "Espaces MathArch");
student.before(tabs, status);
student.after(teacher);
const customNav = element("div", { id: "ma-custom-nav" });
const customReset = button("Réinitialiser la progression personnalisée", () => {
  if (!window.confirm("Effacer la progression des questions personnalisées ?")) return;
  try {
    localStorage.removeItem(statsKey);
    progress = {};
    if (activeCustom) openCustom(activeCustom);
  } catch (error) { showError(error); }
});
document.getElementById("reset").before(customNav);
document.getElementById("reset").after(customReset);
let stored = [];
let hidden = [];
let progress = {};
let demos = [];
let published = [];
let activeCustom;
let draft;
let bankFocus;
const filters = { title: "", chapter: "", difficulty: "", type: "" };

const report = message => { status.textContent = message; };
const showError = error => report(error.name === "QuotaExceededError" ?
  "Espace de stockage insuffisant. Exportez la banque, puis libérez de l’espace ou utilisez une image plus petite." : error.message);
const load = (key, fallback) => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(fallback));
try {
  stored = readBank(load(bankKey, []));
  const excluded = load(bankKey, []).excluded;
  if (Array.isArray(excluded)) hidden = excluded.filter(value => typeof value === "string");
  const savedStats = load(statsKey, {});
  if (savedStats && typeof savedStats === "object" && !Array.isArray(savedStats)) progress = savedStats;
} catch (error) { showError(error); }

const initialButtons = [...document.querySelectorAll("#nav button")];
for (const control of initialButtons) control.addEventListener("click", () => {
  activeCustom = null;
  custom.hidden = true;
  legacyArticle.hidden = false;
  for (const item of customNav.querySelectorAll("button")) item.classList.remove("active");
});
function openCustom(model) {
  report("");
  activeCustom = model;
  custom.hidden = false;
  legacyArticle.hidden = true;
  for (const control of initialButtons) control.classList.remove("active");
  for (const control of customNav.querySelectorAll("button")) control.classList.toggle("active", control.dataset.id === model.id);
  practice(custom, model, {
    stats: () => Object.hasOwn(progress, model.id) ? progress[model.id] : { n: 0, c: 0 },
    onGrade: result => {
      const old = Object.hasOwn(progress, model.id) ? progress[model.id] : { n: 0, c: 0 };
      progress = { ...progress, [model.id]: { n: old.n + 1, c: old.c + Number(result.ok) } };
      try { localStorage.setItem(statsKey, JSON.stringify(progress)); } catch (error) { showError(error); }
    },
  });
}
function customModels() {
  const byId = new Map([...demos, ...published].filter(model => !hidden.includes(model.id)).map(model => [model.id, model]));
  for (const model of stored) byId.set(model.id, { ...model, origin: "Locale" });
  return [...byId.values()];
}
function refreshStudent() {
  const models = customModels();
  customNav.replaceChildren();
  if (!models.length) return;
  customNav.append(element("h3", {}, "Questions personnalisées"));
  const nav = element("nav");
  nav.setAttribute("aria-label", "Questions personnalisées");
  models.forEach(model => {
    const control = button(model.chapter + " · " + model.title, () => openCustom(model));
    control.dataset.id = model.id;
    control.classList.toggle("active", activeCustom?.id === model.id);
    nav.append(control);
  });
  customNav.append(nav);
}
function saveBank(next, nextHidden = hidden) {
  // A single record keeps a change to the bank and its suppressed IDs atomic.
  stash(next, nextHidden);
  stored = next;
  hidden = nextHidden;
  refreshStudent();
}
function stash(models, excluded) {
  try {
    localStorage.setItem(bankKey, JSON.stringify({ schemaVersion: version, questions: models, excluded }));
  } catch (error) {
    if (error.name === "QuotaExceededError") {
      throw new Error("Espace de stockage insuffisant. Exportez la banque, puis libérez de l’espace ou utilisez une image plus petite.", { cause: error });
    }
    throw error;
  }
}

function availableId(requested, reserved = new Set([...builtins, ...customModels()].map(item => item.id))) {
  let id = requested;
  let suffix = 2;
  while (reserved.has(id)) {
    const tail = "-" + suffix++;
    id = requested.slice(0, 80 - tail.length) + tail;
  }
  return id;
}
function clean(model) {
  prepare(model);
  if (model.illustration?.type === "svg") {
    const svg = sanitizeSVG(model.illustration.data);
    model = { ...model, illustration: { ...model.illustration, data: new XMLSerializer().serializeToString(svg) } };
  }
  const create = prepare(model);
  create();
  return model;
}
function personal(model) {
  const { origin, ...data } = model;
  return data;
}
function exportJson(data, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = element("a", { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function requestBank(file, restore = false) {
  if (!file) return;
  try {
    if (file.size > 8_000_000) throw new Error("Le fichier JSON dépasse 8 Mo.");
    const incoming = readBank(JSON.parse(await file.text()));
    if (restore) {
      const reserved = new Set(builtins.map(item => item.id));
      const next = incoming.map(model => {
        if (reserved.has(model.id)) throw new Error("Identifiant dupliqué ou réservé : " + model.id);
        reserved.add(model.id);
        return clean(personal(model));
      });
      if (!window.confirm("Remplacer la banque personnalisée de ce navigateur par ce fichier ?")) return;
      const excluded = [...new Set([...demos, ...published].map(item => item.id))].filter(id => !reserved.has(id));
      saveBank(next, excluded);
      showBank();
      report(next.length + " modèle(s) restauré(s).");
      return;
    }
    const reserved = new Set([...builtins, ...customModels()].map(item => item.id));
    let renamed = 0;
    const next = incoming.map(model => {
      const id = availableId(model.id, reserved);
      renamed += Number(id !== model.id);
      reserved.add(id);
      return clean({ ...personal(model), id });
    });
    saveBank([...stored, ...next]);
    showBank();
    report(next.length + " modèle(s) importé(s). " + renamed + " identifiant(s) renommé(s).");
  } catch (error) { showError(new Error("Importation interrompue. " + error.message, { cause: error })); }
}

function saveDraft(model) {
  const base = draft.original;
  const key = base?.id;
  if ([...builtins, ...customModels()].some(item => item.id === model.id && item.id !== key)) {
    throw new Error("Cet identifiant est déjà utilisé.");
  }
  const saved = clean(personal(model));
  const next = stored.filter(item => item.id !== key);
  next.push(saved);
  const nextHidden = hidden.filter(id => id !== model.id);
  if (key && model.id !== key && [...demos, ...published].some(item => item.id === key)) nextHidden.push(key);
  saveBank(next, nextHidden);
  showBank();
  report("Modèle enregistré.");
}
function edit(model, originalModel = null) {
  draft = { model, original: originalModel };
  teacherContent.replaceChildren();
  const workspace = element("div");
  const preview = element("section", { className: "ma-preview", hidden: true });
  teacherContent.append(workspace, preview);
  const focusPreview = () => {
    preview.hidden = false;
    preview.tabIndex = -1;
    preview.focus();
  };
  editor(workspace, model, {
    save: saveDraft,
    back: showBank,
    preview: current => {
      practice(preview, current, { teacher: true });
      focusPreview();
    },
    test: current => {
      const result = testVariants(current);
      preview.replaceChildren(element("h2", {}, "Test de génération"),
        element("p", {}, result.successes + " variantes valides sur 100."),
        element("ul", {}, ...[...result.errors].map(([message, count]) => element("li", {}, count + " · " + message))));
      focusPreview();
    },
  });
}

function duplicate(model) {
  const content = model.legacy ? builtinTemplate(model) : personal(model);
  const id = availableId(model.id.slice(0, 74) + "-copie");
  const dated = blank(id);
  edit({ ...content, id, title: model.title + " (copie)", createdAt: dated.createdAt, updatedAt: dated.updatedAt });
  report("Enregistrez le modèle pour conserver la copie.");
}

function showBank() {
  draft = null;
  report("");
  const toolbar = element("div", { className: "actions" });
  const upload = element("input", { type: "file", accept: ".json,application/json", multiple: true });
  upload.onchange = async () => {
    const files = Array.from(upload.files);
    if (files.length === 1) return requestBank(files[0]);
    try {
      const questions = [];
      for (const file of files) {
        if (file.size > 8_000_000) throw new Error("Le fichier JSON dépasse 8 Mo.");
        questions.push(...readBank(JSON.parse(await file.text())));
      }
      await requestBank(new Blob([JSON.stringify({ schemaVersion: version, questions })], { type: "application/json" }));
    } catch (error) { showError(error); }
  };
  const restore = element("input", { type: "file", accept: ".json,application/json", hidden: true });
  restore.onchange = () => requestBank(restore.files[0], true);
  toolbar.append(button("Créer une question", () => edit(blank(availableId("question")))),
    button("Exporter la banque personnalisée", () => exportJson({
      schemaVersion: version, questions: customModels().map(personal),
    }, "banque-matharch.json")), element("label", {}, "Importer des fichiers JSON", upload),
    button("Restaurer une banque", () => { restore.value = ""; restore.click(); }), restore);
  const filterBox = element("div", { className: "ma-grid" });
  const cards = element("div", { className: "ma-cards" });
  const all = [...builtins, ...customModels()];
  const chapterNames = Object.fromEntries([...new Set(all.map(model => model.chapter))].sort().map(key => [key, Object.hasOwn(chapters, key) ? chapters[key] : key]));
  function filter(key, title, options) {
    const input = options ? element("select", {}, element("option", { value: "" }, "Tous"),
      ...Object.entries(options).map(([value, label]) => element("option", { value }, label))) : element("input", { type: "search" });
    input.value = filters[key];
    input.oninput = () => { filters[key] = input.value; renderCards(); };
    filterBox.append(element("label", {}, title, input));
  }
  filter("title", "Rechercher un titre");
  filter("chapter", "Chapitre", chapterNames);
  filter("difficulty", "Difficulté", Object.fromEntries(difficulties.map(value => [value, value])));
  filter("type", "Type de réponse", types);
  function renderCards() {
    const search = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const matches = all.filter(model => search(model.title).includes(search(filters.title)) &&
      (!filters.chapter || model.chapter === filters.chapter) && (!filters.difficulty || model.difficulty === filters.difficulty)
      && (!filters.type || model.answer.type === filters.type));
    cards.replaceChildren(...matches.map(model => {
      const actions = element("div", { className: "actions" });
      actions.append(button("Prévisualiser", () => {
        const pane = element("section", { className: "ma-preview" });
        teacherContent.replaceChildren(button("Retour à la banque", showBank), pane);
        practice(pane, model, { teacher: true, legacy: model.legacy });
        pane.tabIndex = -1;
        pane.focus();
      }), button("Dupliquer", () => {
        try { duplicate(model); } catch (error) { showError(error); }
      }), button("Exporter", () => {
        try { exportJson(model.legacy ? builtinTemplate(model) : personal(model), model.id + ".json"); }
        catch (error) { showError(error); }
      }));
      if (!model.legacy) {
        actions.append(button("Modifier", () => edit(personal(model), model)), button("Supprimer", () => {
          if (!window.confirm("Supprimer « " + model.title + " » de cet espace ?")) return;
          try {
            const fallback = [...demos, ...published].some(item => item.id === model.id);
            saveBank(stored.filter(item => item.id !== model.id), fallback ? [...new Set([...hidden, model.id])] : hidden);
            showBank();
            report("Modèle supprimé.");
          } catch (error) { showError(error); }
        }));
      }
      return element("section", { className: "ma-card" },
        element("h3", {}, model.title),
        element("p", {}, model.origin + " · " + (chapterNames[model.chapter] ?? model.chapter) + " · " +
          model.difficulty + " · " + types[model.answer.type]), actions);
    }));
    if (!matches.length) cards.append(element("p", {}, "Aucune question pour ces filtres."));
  }
  renderCards();
  teacherContent.replaceChildren(element("h2", {}, "Banque de questions"),
    element("p", {}, "Espace local de développement et de pratique formative, ouvert sans authentification. Les modifications restent dans ce navigateur."),
    toolbar, filterBox, cards);
  if (bankFocus) teacherContent.querySelector("button")?.focus();
  bankFocus = true;
}

const studentTab = button("Espace étudiant", () => switchSpace("student"));
const teacherTab = button("Espace enseignant", () => switchSpace("teacher"));
tabs.append(studentTab, teacherTab);
function switchSpace(space) {
  const inTeacher = space === "teacher";
  student.hidden = inTeacher;
  teacher.hidden = !inTeacher;
  studentTab.setAttribute("aria-current", inTeacher ? "false" : "page");
  teacherTab.setAttribute("aria-current", inTeacher ? "page" : "false");
  if (inTeacher && !teacherContent.hasChildNodes()) showBank();
  if (!inTeacher && activeCustom) {
    const current = customModels().find(model => model.id === activeCustom.id);
    if (!current) initialButtons[0]?.click();
    else if (current.updatedAt !== activeCustom.updatedAt) openCustom(current);
  }
  try { localStorage.setItem(modeKey, space); } catch { /* The preference is optional. */ }
}
let lastMode;
try { lastMode = localStorage.getItem(modeKey); } catch { /* Open the student space by default. */ }
switchSpace(lastMode);
refreshStudent();
async function publishedBank(path, origin, optional = false) {
  const response = await fetch(path);
  if (optional && response.status === 404) return [];
  if (!response.ok) throw new Error("Banque inaccessible · " + path);
  const reserved = new Set(builtins.map(item => item.id));
  return readBank(await response.json()).map(model => {
    if (reserved.has(model.id)) throw new Error("Identifiant de banque dupliqué ou réservé · " + model.id);
    reserved.add(model.id);
    return { ...model, origin };
  });
}
Promise.allSettled([
  publishedBank("./demonstrations.json", "Démonstration"),
  publishedBank("./banque-publiee.json", "Publiée", true),
]).then(([demoResult, publishedResult]) => {
  if (demoResult.status === "fulfilled") demos = demoResult.value;
  if (publishedResult.status === "fulfilled") published = publishedResult.value;
  refreshStudent();
  if (!teacher.hidden && !draft && teacherContent.querySelector(".ma-cards")) showBank();
  const failures = [demoResult, publishedResult].filter(result => result.status === "rejected");
  if (failures.length) report(failures.map(result => result.reason.message).join(" "));
});

function builtinTemplate(model) {
  const index = builtins.indexOf(model);
  const definitions = [
    { statement: "Quelle mesure en pouces est indiquée par la flèche ?", variables: [{ name: "n", type: "integer", min: 1, max: 95 }],
      answer: { type: "fraction", expected: "n/16", unit: "po" }, illustration: { type: "generator", generator: "ruler", params: { inches: "n/16" } },
      solution: "Chaque graduation vaut 1/16 po. La flèche indique {n}/16 po." },
    { statement: "Calculez {a}/16 + {b}/16.", variables: [{ name: "a", type: "integer", min: 1, max: 15 }, { name: "b", type: "integer", min: 1, max: 15 }],
      calculatedVariables: [{ name: "n", expression: "a+b" }], answer: { type: "fraction", expected: "n/16" }, solution: "Avec le dénominateur commun 16, la somme vaut {n}/16." },
    { statement: "Calculez {a}/16 − {b}/16.", variables: [{ name: "a", type: "integer", min: 17, max: 48 }, { name: "b", type: "integer", min: 1, max: 16 }],
      calculatedVariables: [{ name: "n", expression: "a-b" }], answer: { type: "fraction", expected: "n/16" }, solution: "Avec le dénominateur commun 16, la différence vaut {n}/16." },
    { statement: "Additionnez {a} pi {b} po et {c} pi {d} po.", variables: [
      { name: "a", type: "integer", min: 1, max: 9 }, { name: "b", type: "fraction", min: 0, max: 191, denominator: 16 },
      { name: "c", type: "integer", min: 1, max: 9 }, { name: "d", type: "fraction", min: 0, max: 191, denominator: 16 }],
      calculatedVariables: [{ name: "total", expression: "12*(a+c)+b+d" }],
      answer: { type: "imperial", expected: "total", precision: 16 }, solution: "Convertissez les pieds en pouces, puis additionnez. Le total vaut {total} po." },
    {},
    { statement: "Convertissez {a} {unite.de} en {unite.vers}.", variables: [
      { name: "a", type: "decimal", min: 0.1, max: 99.9, decimals: 1 }, { name: "unite", type: "objects", values: [
        { de: "m", vers: "cm", facteur: 100 }, { de: "cm", vers: "mm", facteur: 10 }, { de: "mm", vers: "m", facteur: 0.001 },
        { de: "m²", vers: "cm²", facteur: 10000 }, { de: "m³", vers: "L", facteur: 1000 }] }],
      calculatedVariables: [{ name: "resultat", expression: "a*unite.facteur" }], answer: { type: "decimal", expected: "resultat" },
      solution: "Multipliez {a} par {unite.facteur} pour obtenir {resultat} {unite.vers}." },
    { statement: "Convertissez {a} {unite.de} en {unite.vers}, au centième près.", variables: [
      { name: "a", type: "decimal", min: 1, max: 50, decimals: 1 }, { name: "unite", type: "objects", values: [
        { de: "po", vers: "cm", facteur: 2.54 }, { de: "pi", vers: "m", facteur: 0.3048 }, { de: "cm", vers: "po", facteur: 1 / 2.54 }] }],
      calculatedVariables: [{ name: "resultat", expression: "round(a*unite.facteur*100)/100" }],
      answer: { type: "decimal", expected: "resultat", precision: 2 },
      solution: "Multipliez {a} par {unite.facteur} et arrondissez à {resultat} {unite.vers}." },
    {}, {},
    { statement: "Calculez la pente en pourcentage, au dixième près.", variables: [
      { name: "rise", type: "integer", min: 2, max: 12 }, { name: "run", type: "constant", value: 12 }],
      calculatedVariables: [{ name: "pct", expression: "round(rise/run*1000)/10" }],
      illustration: { type: "generator", generator: "roof", params: { rise: "rise", run: "run" } },
      answer: { type: "decimal", expected: "pct", unit: "%", precision: 1 }, solution: "{rise} ÷ {run} × 100 ≈ {pct} %." },
  ];
  const demoId = { 4: "demo-pieds", 7: "demo-echelle", 8: "demo-mur" }[index];
  const demo = demos.find(item => item.id === demoId);
  if (demoId && !demo) throw new Error("Les modèles de démonstration sont nécessaires pour cette opération.");
  return { ...blank(model.id + "-modele"), ...(demo ? personal(demo) : definitions[index]),
    id: model.id + "-modele", title: model.title, chapter: model.chapter };
}
