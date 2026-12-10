import { chapters, difficulties, generators, types, variableTypes } from "./engine.mjs";
import { button, element } from "./practice.mjs";

const lines = text => text.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
const frenchNumber = text => {
  const value = Number(text.replace(",", "."));
  if (!text.trim() || !Number.isFinite(value)) throw new Error("Nombre invalide : " + text);
  return value;
};
const selectOptions = values => Object.fromEntries(values.map(value => [value, value]));

function section(title, ...children) {
  return element("section", { className: "ma-section" }, element("h3", {}, title), ...children);
}

function control(parent, label, initial = "", { options, decode = value => value, encode = String, multiline = false, kind = "text" } = {}) {
  const input = options ? element("select", {}, ...Object.entries(options).map(([value, text]) =>
    element("option", { value }, text))) : multiline ? element("textarea", { rows: 3 }) : element("input", { type: kind });
  if (kind === "checkbox") input.checked = Boolean(initial);
  else input.value = initial == null ? "" : encode(initial);
  parent.append(element("label", {}, label, input));
  return { input, read: () => {
    try { return decode(kind === "checkbox" ? input.checked : input.value); }
    catch (error) { throw new Error(label + " · " + error.message); }
  } };
}

function mapped(parent, data, schema) {
  const getters = Object.entries(schema).map(([key, [label, options]]) =>
    [key, control(parent, label, data[key], options).read]);
  return () => Object.fromEntries(getters.map(([key, get]) => [key, get()]).filter(([, value]) => value !== undefined));
}

function collection(parent, initial, label, build, empty) {
  const list = element("div");
  const rows = [];
  function refresh() {
    list.replaceChildren(...rows.map(row => row.box));
    rows.forEach((row, index) => {
      row.up.disabled = index === 0;
      row.down.disabled = index === rows.length - 1;
      row.box.querySelector("legend").textContent = label + " " + (index + 1);
    });
  }
  function add(data, focus = false) {
    const body = element("div", { className: "ma-grid" });
    const read = build(body, data);
    const move = offset => {
      const index = rows.indexOf(row);
      const other = index + offset;
      [rows[index], rows[other]] = [rows[other], row];
      refresh();
      (offset < 0 && !row.up.disabled ? row.up : offset > 0 && !row.down.disabled ? row.down : body.querySelector("input, select")).focus();
    };
    const up = button("Monter", () => move(-1));
    const down = button("Descendre", () => move(1));
    const remove = button("Retirer", () => {
      if (!window.confirm("Retirer cette entrée du modèle ?")) return;
      rows.splice(rows.indexOf(row), 1);
      refresh();
      addButton.focus();
    });
    const box = element("fieldset", {}, element("legend"), body, element("div", { className: "actions" }, up, down, remove));
    const row = { box, read, up, down };
    rows.push(row);
    refresh();
    if (focus) body.querySelector("input, select")?.focus();
  }
  const addButton = button("Ajouter · " + label.toLowerCase(), () => add(empty, true));
  parent.append(list, addButton);
  initial.forEach(data => add(data));
  return () => rows.map(row => row.read());
}

const number = { decode: frenchNumber };
const optionalNumber = { decode: text => text.trim() ? frenchNumber(text) : undefined };
const textLines = { multiline: true, decode: lines, encode: values => values.join("\n") };

function variableRow(parent, data) {
  const name = control(parent, "Nom de la variable", data.name).read;
  const type = control(parent, "Type de variable", data.type, { options: variableTypes });
  const params = element("div", { className: "ma-grid ma-span" });
  parent.append(params);
  let read;
  function render(state) {
    params.replaceChildren();
    const interval = { min: ["Minimum", number], max: ["Maximum", number] };
    const schemas = {
      integer: { ...interval, step: ["Pas", optionalNumber] },
      decimal: { ...interval, decimals: ["Nombre de décimales", number] },
      fraction: { min: ["Numérateur minimum", number], max: ["Numérateur maximum", number],
        denominator: ["Dénominateur", number] },
      numbers: { values: ["Nombres (un par ligne)", { ...textLines, decode: value => lines(value).map(frenchNumber) }] },
      texts: { values: ["Textes (un par ligne)", textLines] },
    };
    if (type.read() === "objects") {
      const objects = element("div", { className: "ma-span" });
      params.append(objects);
      const rows = collection(objects, state.values ?? [], "Objet", (container, item) => {
        const properties = collection(container, Object.entries(item), "Propriété", (row, [key, value]) => {
          const property = control(row, "Nom de la propriété", key);
          const scalar = scalarControl(row, value);
          return () => [property.read(), scalar()];
        }, ["", ""]);
        return () => {
          const entries = properties();
          if (new Set(entries.map(([key]) => key)).size !== entries.length) throw new Error("Propriété en double.");
          return Object.fromEntries(entries);
        };
      }, {});
      read = () => ({ values: rows() });
    } else if (type.read() === "constant") {
      const value = scalarControl(params, state.value);
      read = () => ({ value: value() });
    } else read = mapped(params, state, schemas[type.read()]);
  }
  type.input.onchange = () => render({});
  render(data);
  return () => ({ name: name(), type: type.read(), ...read() });
}

function scalarControl(parent, initial) {
  const type = control(parent, "Type de valeur", typeof initial === "number" ? "number" : "text",
    { options: { text: "Texte", number: "Nombre" } });
  const value = control(parent, "Valeur", initial);
  return () => type.read() === "number" ? frenchNumber(value.read()) : value.read();
}

const numericTypes = Object.fromEntries(Object.entries(types).slice(0, 4));
function answerSettings(parent, data, type) {
  const schema = {
    label: ["Libellé"], unit: ["Unité"], expected: [type === "choice" ? "Numéro du bon choix (à partir de 1) ou expression" :
      type === "imperial" ? "Valeur attendue en pouces ou expression" : "Valeur attendue ou expression"],
    points: ["Points", optionalNumber], correct: ["Rétroaction — bonne réponse", { multiline: true }],
    incorrect: ["Rétroaction — mauvaise réponse", { multiline: true }],
  };
  if (type !== "choice") Object.assign(schema, {
    absolute: ["Tolérance absolue", optionalNumber], relative: ["Tolérance relative (ex. 0,01)", optionalNumber],
    precision: [type === "imperial" ? "Subdivision du pouce" : "Nombre de décimales demandé",
      type === "imperial" ? { options: { "": "Par défaut (1/8 po)", ...selectOptions(["2", "4", "8", "16", "32"]) },
        decode: value => value ? Number(value) : undefined } : optionalNumber],
    form: ["Forme exigée", { options: { equivalent: "Valeurs équivalentes", ...numericTypes } }],
    reduced: ["Exiger une fraction irréductible", { kind: "checkbox" }],
  });
  if (type === "choice") schema.options = ["Choix (un par ligne)", textLines];
  return mapped(parent, { label: "Réponse", form: "equivalent", ...data }, schema);
}

function answerEditor(parent, initial) {
  const type = control(parent, "Type de réponse", initial.type, { options: types });
  const content = element("div", { className: "ma-grid" });
  parent.append(content);
  let read;
  function render(data) {
    content.replaceChildren();
    if (type.read() === "fields") {
      const rows = element("div", { className: "ma-span" });
      content.append(rows);
      const fields = collection(rows, data.fields ?? [], "Champ", (body, field) => {
        const kind = control(body, "Type du champ", field.type, { options: numericTypes });
        const settings = element("div", { className: "ma-grid ma-span" });
        body.append(settings);
        let readField;
        function refresh(state) {
          settings.replaceChildren();
          readField = answerSettings(settings, state, kind.read());
        }
        kind.input.onchange = () => refresh(field);
        refresh(field);
        return () => ({ type: kind.read(), ...readField() });
      }, { type: "decimal", expected: "0" });
      read = () => ({ fields: fields() });
    } else read = answerSettings(content, data, type.read());
  }
  type.input.onchange = () => render({});
  render(initial);
  return () => ({ type: type.read(), ...read() });
}

function illustrationEditor(parent, initial) {
  const kind = control(parent, "Type d’illustration", initial?.type ?? "", {
    options: { "": "Aucune", image: "Image PNG ou JPEG", svg: "SVG statique", generator: "Générateur SVG" },
  });
  const body = element("div", { className: "ma-grid" });
  parent.append(body);
  let read;
  function render(data) {
    body.replaceChildren();
    const type = kind.read();
    if (!type) {
      read = () => null;
      return;
    }
    const alt = control(body, "Texte alternatif", data.alt).read;
    if (type === "generator") {
      const generator = control(body, "Générateur", data.generator ?? "ruler",
        { options: { ruler: "Règle impériale", wall: "Coupe de mur", roof: "Pente de toiture" } });
      const labels = { inches: "Pouces", brick: "Brique", air: "Lame d’air", insulation: "Isolant", stud: "Ossature",
        gypsum: "Gypse", rise: "Montée", run: "Portée" };
      const bindings = element("div", { className: "ma-grid ma-span" });
      body.append(bindings);
      let params;
      function refresh(values) {
        bindings.replaceChildren();
        params = mapped(bindings, values, Object.fromEntries(generators[generator.read()].map(key => [key, [labels[key] + " (expression)"]])));
      }
      refresh(data.params ?? {});
      generator.input.onchange = () => refresh({});
      read = () => ({ type, generator: generator.read(), params: params(), alt: alt() });
    } else {
      const status = element("span", { role: "status" }, data.data ? "Fichier chargé." : "");
      const upload = element("input", { type: "file", accept: type === "svg" ? ".svg,image/svg+xml" : "image/png,image/jpeg" });
      let source = data.data ?? "";
      let loading = false;
      let sequence = 0;
      const markup = type === "svg" ? control(body, "Source SVG", source, { multiline: true }) : null;
      upload.onchange = async () => {
        const file = upload.files[0];
        if (!file) return;
        const token = ++sequence;
        if (file.size > 1_100_000 || type === "image" && !["image/png", "image/jpeg"].includes(file.type)) {
          loading = false;
          status.textContent = "Fichier incompatible ou trop volumineux.";
          return;
        }
        loading = true;
        try {
          const contents = await (type === "svg" ? file.text() : new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
            reader.readAsDataURL(file);
          }));
          if (token !== sequence) return;
          source = contents;
          if (markup) markup.input.value = source;
          status.textContent = "Fichier chargé.";
        } catch (error) {
          if (token === sequence) status.textContent = error.message;
        } finally {
          if (token === sequence) loading = false;
        }
      };
      body.append(element("label", {}, "Charger un fichier", upload, status));
      read = () => {
        if (loading) throw new Error("Le fichier est en cours de lecture.");
        return { type, data: markup?.read() ?? source, alt: alt() };
      };
    }
  }
  kind.input.onchange = () => render({});
  render(initial ?? {});
  return () => read();
}

export function editor(target, model, actions) {
  const form = element("form", { noValidate: true });
  const error = element("p", { className: "ma-message" });
  error.setAttribute("role", "status");
  const general = element("div", { className: "ma-grid" });
  const chapterList = element("datalist", { id: "ma-chapters" }, ...Object.entries(chapters).map(([value, name]) =>
    element("option", { value, label: name })));
  const meta = mapped(general, model, {
    id: ["Identifiant unique"], title: ["Titre"], chapter: ["Chapitre (code initial ou nom libre)"], topic: ["Notion"],
    difficulty: ["Difficulté", { options: selectOptions(difficulties) }],
    tags: ["Mots-clés (un par ligne)", textLines], description: ["Description facultative", { multiline: true }],
    points: ["Pondération par défaut", number],
  });
  general.querySelectorAll("input")[2].setAttribute("list", chapterList.id);
  const statement = section("Énoncé");
  statement.append(element("p", {}, "Insérez une variable avec {nom_variable} ou {objet.propriete}. Encadrez le LaTeX par $…$ ou $$…$$."));
  const prompt = control(statement, "Texte de la question", model.statement, { multiline: true }).read;
  const variables = section("Variables aléatoires");
  const random = collection(variables, model.variables, "Variable", variableRow, { name: "", type: "integer", min: 1, max: 10 });
  const calculations = section("Variables calculées");
  const computed = collection(calculations, model.calculatedVariables, "Calcul",
    (body, item) => mapped(body, item, { name: ["Nom de variable"], expression: ["Expression"] }), { name: "", expression: "" });
  const constraints = section("Contraintes");
  const conditions = control(constraints, "Comparaisons (une par ligne)", model.constraints, textLines).read;
  const answer = section("Réponses attendues");
  const response = answerEditor(answer, model.answer);
  const illustration = section("Illustration");
  const picture = illustrationEditor(illustration, model.illustration);
  const solution = section("Solution détaillée");
  const detail = control(solution, "Solution (texte, variables et LaTeX)", model.solution, { multiline: true }).read;
  const read = () => ({ ...model, ...meta(), statement: prompt(), variables: random(),
    calculatedVariables: computed(), constraints: conditions(), answer: response(), illustration: picture(),
    solution: detail(), updatedAt: new Date().toISOString() });
  function run(action) {
    try {
      error.textContent = "";
      action(read());
    } catch (issue) {
      error.textContent = issue.message;
      error.scrollIntoView({ block: "nearest" });
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    run(actions.save);
  };
  form.append(error, element("div", { className: "actions ma-editor-actions" },
    element("button", { type: "submit", className: "primary" }, "Enregistrer"),
    button("Prévisualiser", () => run(actions.preview)),
    button("Tester 100 variantes", () => run(actions.test)), button("Retour à la banque", actions.back)),
  section("Informations générales", general, chapterList), statement, variables, calculations, constraints, answer, illustration, solution);
  target.replaceChildren(element("h2", {}, model.title ? "Modifier le modèle" : "Créer une question"), form);
  target.querySelector("input")?.focus();
}
