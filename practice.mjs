import { grade, prepare } from "./engine.mjs";
import { renderImage, renderText } from "./visuals.mjs";

export function element(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

export const button = (text, onclick) => element("button", { type: "button", onclick }, text);

export function practice(target, model, { teacher = false, onGrade, stats, legacy, imageUrl } = {}) {
  const prompt = element("div", { className: "ma-text" });
  const drawing = element("div", { className: "ma-drawing" });
  const fields = element("div", { className: "ma-fields" });
  const form = element("form");
  const feedback = element("div", { className: "ma-text" });
  feedback.setAttribute("role", "status");
  const solution = element("div", { className: "ma-text" });
  const debug = element("details");
  const debugValues = element("pre");
  debug.append(element("summary", {}, "Valeurs et réponses attendues"), debugValues);
  const progress = element("p");
  let build, instance, readers, counted, revealed, started;
  const check = element("button", { type: "submit", className: "primary" }, "Vérifier");
  const show = button("Solution", () => {
    if (!instance) return;
    revealed = true;
    renderText(solution, instance.solution || "Aucune solution détaillée.");
  });
  function renderProgress() {
    if (!stats) return;
    const { n, c } = stats();
    progress.textContent = "Questions évaluées : " + n + " · Réussite : " + (n ? Math.round(c / n * 100) + " %" : "—");
  }
  function generate() {
    instance = null;
    fields.replaceChildren();
    drawing.replaceChildren();
    prompt.replaceChildren();
    feedback.replaceChildren();
    solution.replaceChildren();
    debugValues.textContent = "";
    counted = false;
    revealed = false;
    started = performance.now();
    try {
      build ??= legacy || prepare(model);
      const variant = build();
      renderText(prompt, variant.statement);
      if (variant.legacyDrawing) drawing.innerHTML = variant.legacyDrawing;
      else if (imageUrl && variant.illustration?.type === "image") {
        const img = element("img", { src: imageUrl, alt: variant.illustration.alt });
        img.onerror = () => renderImage(drawing, variant.illustration);
        drawing.append(img);
      } else renderImage(drawing, variant.illustration);
      readers = variant.answer.map(field => {
        const label = field.label + (field.unit ? " (" + field.unit + ")" : "");
        if (field.type === "choice") {
          const select = element("select", {}, element("option", { value: "" }, "Sélectionner"));
          field.options.forEach((option, i) => select.append(element("option", { value: String(i + 1) }, option)));
          fields.append(element("label", {}, label, select));
          return () => select.value;
        }
        const labels = field.type === "imperial" ? ["Pieds", "Pouces entiers", "Fraction de pouce"] : [label];
        const inputs = labels.map(text => {
          const input = element("input", { type: "text", autocomplete: "off",
            inputMode: text === "Pieds" || text === "Pouces entiers" ? "numeric" : "text" });
          fields.append(element("label", {}, text, input));
          return input;
        });
        return () => field.type === "imperial" ? inputs.map(input => input.value) : inputs[0].value;
      });
      instance = variant;
      debugValues.textContent = JSON.stringify({ variables: instance.values, réponses: instance.answer.map(field =>
        field.options ? field.options[field.expected - 1] : field.expected) }, null, 2);
    } catch (error) {
      feedback.textContent = error.message;
    }
    check.disabled = show.disabled = !instance;
    renderProgress();
  }
  form.onsubmit = event => {
    event.preventDefault();
    if (!instance) return;
    const inputs = readers.map(read => read());
    const result = grade(instance, inputs);
    feedback.replaceChildren();
    if (result.valid && !counted && !revealed) {
      counted = true;
      if (onGrade) {
        const submission = { variables: instance.values, inputs, score: result.points, max: result.max,
          correct: result.ok, seconds: Math.min(86400, Math.floor((performance.now() - started) / 1000)) };
        if (globalThis.crypto?.randomUUID) submission.id = crypto.randomUUID();
        onGrade(result, submission);
      }
      renderProgress();
    }
    feedback.append(element("p", {}, (result.ok ? "Bonne réponse." : result.valid ? "Réponse incorrecte." : "Vérifiez les champs saisis.") +
      " " + result.points.toLocaleString("fr-CA") + " / " + result.max.toLocaleString("fr-CA") + " pt"));
    const summary = element("ul");
    result.results.forEach((item, i) => {
      const line = element("li");
      const caption = instance.answer[i].label + " · " + (item.ok ? "Correct" : item.valid ? "Incorrect" : "Invalide");
      line.append(caption);
      if (item.feedback) {
        const detail = element("span");
        renderText(detail, item.feedback);
        line.append(" · ", detail);
      }
      summary.append(line);
    });
    feedback.append(summary);
  };
  form.append(fields, element("div", { className: "actions" }, check, button("Nouvelle variante", generate), show));
  target.replaceChildren(progress, element("h2", {}, model.title), prompt, drawing, form, feedback, solution);
  if (teacher) target.append(debug);
  generate();
}

export function testVariants(model, count = 100) {
  let create;
  try { create = prepare(model); } catch (error) { return { successes: 0, errors: new Map([[error.message, count]]) }; }
  const errors = new Map();
  let successes = 0;
  for (let index = 0; index < count; index++) {
    try {
      const instance = create();
      const drawing = element("div");
      renderImage(drawing, instance.illustration);
      successes++;
    } catch (error) {
      errors.set(error.message, (errors.get(error.message) ?? 0) + 1);
    }
  }
  return { successes, errors };
}
