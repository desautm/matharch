import { blank } from "./engine.mjs";
import { editor } from "./editor.mjs";
import { button, element, practice, testVariants } from "./practice.mjs";
import { sanitizeSVG } from "./visuals.mjs";
import { localRepository } from "./local-repository.mjs";
import { migrationPlan, supabaseRepository } from "./supabase-repository.mjs";
import { authService } from "./auth.mjs";
import { connectSupabase } from "./supabase-client.mjs";
import { summarizeAttempts } from "./statistics.mjs";

const tabs = document.getElementById("ma-tabs");
const status = element("p", { className: "ma-connection", role: "status" }, "Mode local · pratique sans compte");
const panel = element("main", { id: "ma-connected", hidden: true });
const article = element("article");
panel.append(article);
tabs.after(status);
document.querySelector("footer").before(panel);

let auth, repo, account, profile, recovery = false, view = "practice", dirty = false, busy = false, sequence = 0;
let authAction = false;
const nav = button("Supabase", () => open());
const hold = event => { if (dirty || busy) event.preventDefault(); };
window.addEventListener("beforeunload", hold);
const allowExit = () => !busy && (!dirty || confirm("Quitter cette version de travail sans enregistrer ?"));
function report(message) { status.textContent = message; }
function errorMessage(error) { return error.message || "L’opération a échoué. Réessayez."; }
function localMode() {
  if (!allowExit()) return false;
  dirty = false;
  panel.hidden = true;
  article.replaceChildren();
  report(account ? "Mode local · compte Supabase disponible" : "Mode local · connexion Supabase disponible");
  nav.setAttribute("aria-current", "false");
  return true;
}
for (const item of tabs.querySelectorAll("button")) {
  item.addEventListener("click", event => {
    if (!panel.hidden && !localMode()) event.stopImmediatePropagation();
  }, true);
}
function open() {
  document.querySelectorAll("main").forEach(main => { main.hidden = main !== panel; });
  for (const item of tabs.querySelectorAll("button")) item.setAttribute("aria-current", item === nav ? "page" : "false");
  if (account && profile) report("Mode connecté · " + (profile.display_name || account.email));
  if (!article.hasChildNodes()) render();
}
async function connect() {
  try {
    const reset = new URLSearchParams(location.hash.slice(1)).get("type") === "recovery";
    const client = await connectSupabase();
    if (!client) return;
    auth = authService(client);
    tabs.append(nav);
    async function setSession(event, session) {
      const identity = session?.user.id;
      if (event === "PASSWORD_RECOVERY") {
        recovery = true;
        open();
      }
      if (!identity) recovery = false;
      if (identity === account?.id && (profile || !identity) && event !== "PASSWORD_RECOVERY") return;
      const token = ++sequence;
      account = session?.user;
      repo = identity ? supabaseRepository(client, identity) : null;
      profile = null;
      dirty = false;
      busy = false;
      if (repo) {
        try { profile = await repo.profile(); }
        catch (error) {
          if (token !== sequence) return;
          report("Mode local disponible · " + errorMessage(error));
          render();
          return;
        }
      }
      if (token !== sequence) return;
      const localModels = profile?.role !== "student" && profile ? pendingLocalModels() : [];
      if (localModels.length && event !== "PASSWORD_RECOVERY") view = "teacher";
      report(identity && !panel.hidden ? "Mode connecté · " + (profile?.display_name || account.email) :
        "Mode local · connexion Supabase disponible");
      render();
    }
    auth.subscribe((event, session) => {
      if (event !== "TOKEN_REFRESHED") void setSession(event, session);
    });
    const session = await auth.session();
    await setSession(reset ? "PASSWORD_RECOVERY" : "INITIAL_SESSION", session);
    if (!session) report("Mode local · connexion Supabase disponible");
  } catch (error) {
    report("Mode local · Supabase indisponible. " + errorMessage(error));
  }
}
function field(parent, label, properties = {}, tag = "input") {
  const input = element(tag, properties);
  parent.append(element("label", {}, label, input));
  return input;
}
function formButton(text) { return element("button", { type: "submit", className: "primary" }, text); }
function notice() { return element("p", { role: "status", className: "ma-message" }); }
function submit(form, message, action) {
  form.onsubmit = async event => {
    event.preventDefault();
    if (authAction) return;
    authAction = true;
    try { message.textContent = await action() ?? ""; }
    catch (error) { message.textContent = errorMessage(error); }
    finally { authAction = false; }
  };
}
function login(mode = "login") {
  const form = element("form", { className: "ma-section" });
  const message = notice();
  const headings = { login: "Connexion", register: "Créer un compte étudiant", recover: "Réinitialiser le mot de passe" };
  const email = field(form, "Adresse courriel", { type: "email", required: true, autocomplete: "email" });
  const password = mode === "recover" ? null : field(form, "Mot de passe", {
    type: "password", required: true, autocomplete: mode === "register" ? "new-password" : "current-password",
    minLength: mode === "register" ? 8 : 1,
  });
  form.append(formButton(headings[mode]), message);
  submit(form, message, async () => {
    if (mode === "login") return auth.login(email.value.trim(), password.value).then(() => "Connexion en cours…");
    if (mode === "register") {
      await auth.register(email.value.trim(), password.value);
      return "Consultez votre boîte courriel pour confirmer l’adresse.";
    }
    await auth.recover(email.value.trim());
    return "Si un compte utilise cette adresse, un lien de réinitialisation sera envoyé.";
  });
  article.replaceChildren(element("h2", {}, headings[mode]), form,
    element("div", { className: "actions" }, ...Object.keys(headings).filter(key => key !== mode)
      .map(key => button(headings[key], () => login(key)))));
}
function passwordReset() {
  const form = element("form", { className: "ma-section" });
  const password = field(form, "Nouveau mot de passe", { type: "password", required: true, minLength: 8, autocomplete: "new-password" });
  const message = notice();
  form.append(formButton("Enregistrer le mot de passe"), message);
  submit(form, message, async () => {
    await auth.password(password.value);
    recovery = false;
    report("Mot de passe enregistré.");
    render();
  });
  article.replaceChildren(element("h2", {}, "Nouveau mot de passe"), form);
}
function profileView(target) {
  const form = element("form", { className: "ma-section" });
  const name = field(form, "Nom d’affichage", { value: profile.display_name, maxLength: 100, autocomplete: "nickname" });
  const message = notice();
  submit(form, message, async () => {
    await repo.rename(name.value.trim());
    profile.display_name = name.value.trim();
    report("Mode connecté · " + (profile.display_name || account.email));
    return "Nom d’affichage enregistré.";
  });
  form.append(formButton("Enregistrer"), message);
  const roles = { student: "Étudiant", teacher: "Enseignant", admin: "Administrateur" };
  target.replaceChildren(element("h2", {}, "Mon profil"), element("p", {}, account.email + " · " + roles[profile.role]), form);
}
function render() {
  if (recovery && repo) return passwordReset();
  if (!repo) return login();
  const target = element("section");
  const toolbar = element("div", { className: "actions" });
  const choose = (key, label) => button(label, () => {
    if (!allowExit()) return;
    dirty = false;
    view = key;
    render();
  });
  if (profile) {
    toolbar.append(choose("practice", "Questions publiées"), choose("stats", "Mes statistiques"), choose("profile", "Mon profil"));
    if (profile.role !== "student") toolbar.append(choose("teacher", "Ma banque distante"));
  }
  toolbar.append(button("Déconnexion", async () => {
    if (!allowExit()) return;
    try { await auth.logout(); }
    catch (error) { report(errorMessage(error)); }
  }));
  article.replaceChildren(toolbar, target);
  if (!profile) {
    target.append(element("p", {}, "Le profil distant est inaccessible. Le mode local demeure disponible."),
      button("Réessayer", async () => {
        try { profile = await repo.profile(); render(); }
        catch (error) { report(errorMessage(error)); }
      }));
    return;
  }
  if (view === "profile") return profileView(target);
  if (view === "teacher" && profile.role !== "student") return teacherView(target);
  if (view === "stats") return dashboard(target);
  return studentView(target);
}
function select(parent, label, choices, selected = "") {
  const input = field(parent, label, {}, "select");
  input.replaceChildren(...choices.map(([value, text]) => element("option", { value }, text)));
  input.value = selected;
  return input;
}
function definition(model) {
  if (model.illustration?.type !== "svg") return model;
  return { ...model, illustration: { ...model.illustration,
    data: new XMLSerializer().serializeToString(sanitizeSVG(model.illustration.data)) } };
}
function preview(target, model) {
  const area = element("section", { className: "ma-preview" });
  target.replaceChildren(area);
  practice(area, model, { teacher: true });
}
function download(models) {
  const href = URL.createObjectURL(new Blob([JSON.stringify({ schemaVersion: 1, questions: models }, null, 2)],
    { type: "application/json" }));
  const link = element("a", { href, download: "matharch-supabase.json" });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function pendingLocalModels() {
  try { return localRepository(localStorage).loadBank().questions; }
  catch { return []; }
}

async function teacherView(target) {
  const repository = repo;
  const message = notice();
  const body = element("div");
  const layout = element("div");
  target.replaceChildren(element("h2", {}, "Ma banque distante"), message, layout, body);
  let courses, questions, catalog, chosen = "";
  async function load(text) {
    try {
      [courses, questions, catalog] = await Promise.all([repository.courses(), repository.questions(), repository.catalog()]);
      if (!target.isConnected || repo !== repository) return;
      chosen = courses.some(item => item.id === chosen) ? chosen : courses[0]?.id ?? "";
      if (text) message.textContent = text;
      bank();
    } catch (error) { message.textContent = errorMessage(error); }
  }
  function action(label, operation) {
    const control = button(label, async () => {
      if (control.disabled || busy || !target.isConnected) return;
      control.disabled = true;
      try { await operation(); }
      catch (error) { message.textContent = errorMessage(error); }
      finally { control.disabled = false; }
    });
    return control;
  }
  function bank() {
    body.replaceChildren();
    const courseForm = element("form", { className: "ma-grid" });
    const code = field(courseForm, "Code du nouveau cours", { required: true, maxLength: 40 });
    const title = field(courseForm, "Titre du nouveau cours", { required: true, maxLength: 200 });
    const description = field(courseForm, "Description du cours", { maxLength: 4000 }, "textarea");
    courseForm.append(formButton("Créer le cours"));
    const addCourse = element("details", {}, element("summary", {}, "Créer un cours"), courseForm);
    courseForm.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      try {
        const course = await repository.createCourse({ code: code.value.trim(), title: title.value.trim(), description: description.value.trim() });
        chosen = course.id;
        await load("Cours créé.");
      } catch (error) { message.textContent = errorMessage(error); }
      finally { busy = false; }
    };
    const course = select(layout, "Cours de la banque", courses.map(item => [item.id, item.code + " · " + item.title]), chosen);
    course.onchange = () => { chosen = course.value; bank(); };
    const courseLabel = course.parentElement;
    layout.replaceChildren(courseLabel, addCourse);
    if (!chosen) {
      body.append(element("p", {}, "Créez un cours pour commencer votre banque."));
      return;
    }
    const pending = migrationPlan(pendingLocalModels(), questions).filter(item => !item.existing).length;
    body.append(element("div", { className: "actions" },
      button("Créer une question", () => editRemote(blank("question-" + crypto.randomUUID()))),
      action("Actualiser", () => load("Banque actualisée.")),
      action("Exporter la banque du cours", async () => {
        const models = await Promise.all(questions.filter(row => row.course_id === chosen && !row.archived_at)
          .map(async row => {
            const versions = await repository.versions(row.id);
            return { ...versions.find(item => item.id === row.current_version_id).definition, id: row.local_id ?? row.id };
          }));
        download(models);
      }),
      button("Importer mes questions locales" + (pending ? " (" + pending + ")" : ""), migrate)));
    const filters = element("div", { className: "ma-grid" });
    const rows = questions.filter(row => row.course_id === chosen);
    const statuses = { draft: "Brouillon", private: "Privée", published: "Publiée", archive: "Archivée" };
    const state = select(filters, "Statut", [["", "Actives"], ...Object.entries(statuses)]);
    const choices = key => [["", "Tous"], ...[...new Set(rows.map(row => row[key]).filter(Boolean))].sort().map(value => [value, value])];
    const chapter = select(filters, "Chapitre", choices("chapter"));
    const topic = select(filters, "Notion", choices("topic"));
    const difficulty = select(filters, "Difficulté", choices("difficulty"));
    const cards = element("div", { className: "ma-cards" });
    function filter() {
      const filtered = rows.filter(row => (state.value ? (row.archived_at ? "archive" : row.status) === state.value : !row.archived_at) &&
        (!chapter.value || chapter.value === row.chapter) && (!topic.value || topic.value === row.topic) &&
        (!difficulty.value || difficulty.value === row.difficulty));
      cards.replaceChildren(...filtered.map(row => {
        const actions = element("div", { className: "actions" }, action("Historique", () => history(row)));
        if (!row.archived_at) {
          actions.append(action("Modifier", async () => {
            const current = (await repository.versions(row.id)).find(version => version.id === row.current_version_id);
            if (!current) throw new Error("La version de travail a changé. Actualisez la banque.");
            editRemote(current.definition, row, current);
          }), action(row.published_version_id === row.current_version_id ? "Dépublier" : "Publier la version de travail", async () => {
            const unpublish = row.published_version_id === row.current_version_id;
            await repository.status(row, unpublish ? "unpublish" : "publish");
            await load(unpublish ? "Question dépubliée." : "Version de travail publiée.");
          }), action("Archiver", async () => {
            if (!confirm("Archiver cette question et la retirer du catalogue ?")) return;
            await repository.status(row, "archive");
            await load("Question archivée.");
          }));
          if (row.status === "published" && row.published_version_id !== row.current_version_id) {
            actions.append(action("Dépublier", async () => { await repository.status(row, "unpublish"); await load("Question dépubliée."); }));
          }
        }
        const text = statuses[row.archived_at ? "archive" : row.status] +
          (row.status === "published" && row.current_version_id !== row.published_version_id ? " · version de travail distincte" : "");
        return element("section", { className: "ma-card" }, element("h3", {}, row.title), element("p", {}, text), actions);
      }));
      if (!filtered.length) cards.append(element("p", {}, "Aucune question pour ces filtres."));
    }
    for (const control of [state, chapter, topic, difficulty]) control.onchange = filter;
    filter();
    body.append(filters, cards);
    if (catalog.length) {
      const copies = element("details", {}, element("summary", {}, "Dupliquer une question publiée"));
      for (const row of catalog) copies.append(element("div", { className: "actions" },
        element("span", {}, row.course_code + " · " + row.definition.title),
        action("Dupliquer", async () => {
          await repository.duplicate(definition(row.definition), chosen);
          await load("Copie enregistrée comme brouillon.");
        })));
      body.append(copies);
    }
  }
  async function history(row) {
    const versions = await repository.versions(row.id);
    if (!target.isConnected || repo !== repository) return;
    const output = element("div");
    layout.replaceChildren();
    body.replaceChildren(button("Retour à la banque", bank), element("h3", {}, "Historique · " + row.title));
    for (const version of versions) {
      const markers = (version.id === row.current_version_id ? " · travail" : "") +
        (version.id === row.published_version_id ? " · publiée" : "");
      const actions = element("div", { className: "actions" },
        element("span", {}, "Version " + version.version_number + markers + " · " + new Date(version.created_at).toLocaleString("fr-CA")),
        button("Consulter", () => preview(output, version.definition)));
      if (version.id !== row.current_version_id && !row.archived_at) {
        actions.append(button("Restaurer dans l’éditeur", () =>
          editRemote(version.definition, row, versions.find(item => item.id === row.current_version_id))));
      }
      body.append(actions);
    }
    body.append(output);
  }
  function editRemote(model, row, current) {
    if (!target.isConnected || repo !== repository) return;
    layout.replaceChildren();
    const editPane = element("div");
    const output = element("div");
    const changes = element("p", { role: "status" }, row ? "Version de travail distante" : "Nouveau brouillon");
    body.replaceChildren(changes, editPane, output);
    const restoring = !!row && current?.definition !== model;
    dirty = !row || restoring;
    const mark = () => { dirty = true; changes.textContent = "Modifications non enregistrées."; };
    editPane.addEventListener("input", mark);
    editPane.addEventListener("click", event => {
      if (/^(Ajouter|Monter|Descendre|Retirer)/.test(event.target.closest("button")?.textContent ?? "")) mark();
    });
    editor(editPane, model, {
      back: () => { if (allowExit()) { dirty = false; bank(); } },
      preview: model => preview(output, definition(model)),
      test: model => {
        const report = testVariants(definition(model));
        output.replaceChildren(element("p", {}, report.successes + " variantes valides sur 100."),
          ...[...report.errors].map(([error, count]) => element("p", {}, count + " · " + error)));
      },
      save: async model => {
        if (busy) return;
        busy = true;
        try {
          for (const control of editPane.querySelectorAll("input,select,textarea,button")) {
            if (!control.disabled) { control.disabled = true; control.dataset.saving = "true"; }
          }
          await repository.save({ id: row?.id, course: row?.course_id ?? chosen, expected: row?.current_version_id,
            model: definition(model), previous: current?.definition, forceVersion: restoring, asset: current?.question_assets?.[0] ?? current?.question_assets });
          dirty = false;
          await load("Version de travail enregistrée.");
        } catch (error) { changes.textContent = "Version non enregistrée · " + errorMessage(error); }
        finally {
          for (const control of editPane.querySelectorAll("[data-saving]")) {
            control.disabled = false;
            delete control.dataset.saving;
          }
          busy = false;
        }
      },
    });
  }
  function migrate() {
    let models;
    try { models = localRepository(localStorage).loadBank().questions; }
    catch (error) { message.textContent = errorMessage(error); return; }
    const plan = migrationPlan(models, questions);
    const list = element("div");
    const selection = [];
    for (const { model, existing } of plan) {
      const checked = element("input", { type: "checkbox", checked: !existing, disabled: !!existing });
      list.append(element("label", {}, checked, " " + model.title + " · " + model.id +
        (existing ? " · identifiant déjà importé" : "")));
      selection.push({ model, checked, existing });
    }
    const outcome = notice();
    layout.replaceChildren();
    body.replaceChildren(button("Retour à la banque", () => { if (!busy) void load(); }),
      element("h3", {}, plan.length + " question(s) locale(s) détectée(s)"), list,
      button("Importer la sélection", async () => {
        if (busy) return;
        busy = true;
        const messages = [];
        for (const { model, checked, existing } of selection) {
          if (existing || !checked.checked || checked.disabled) continue;
          try {
            await repository.save({ course: chosen, sourceId: model.id, model: definition(model) });
            checked.disabled = true;
            messages.push(model.title + " · importée");
          } catch (error) { messages.push(model.title + " · " + errorMessage(error)); }
        }
        outcome.textContent = messages.join("\n") || "Aucune question sélectionnée.";
        busy = false;
      }), outcome);
  }
  await load();
}

async function studentView(target) {
  const repository = repo;
  const message = notice();
  const filters = element("div", { className: "ma-grid" });
  const list = element("div", { className: "ma-cards" });
  const exercise = element("section");
  const receipts = element("div");
  target.replaceChildren(element("h2", {}, "Questions publiées"), message, filters, list, exercise, receipts);
  try {
    const catalog = await repository.catalog();
    if (!target.isConnected) return;
    const courses = new Map(catalog.map(row => [row.course_id, row.course_code + " · " + row.course_title]));
    const course = select(filters, "Cours", [["", "Tous"], ...courses]);
    const chapter = select(filters, "Chapitre", [["", "Tous"], ...[...new Set(catalog.map(row => row.definition.chapter))].sort().map(value => [value, value])]);
    let opening = 0;
    function show() {
      const rows = catalog.filter(row => (!course.value || row.course_id === course.value) &&
        (!chapter.value || row.definition.chapter === chapter.value));
      list.replaceChildren(...rows.map(row => element("section", { className: "ma-card" },
        element("h3", {}, row.definition.title), element("p", {}, row.course_code + " · Chapitre " + row.definition.chapter),
        button("Pratiquer", async () => {
          const token = ++opening;
          message.textContent = "";
          let url;
          try { url = await repository.imageUrl(row.storage_path); }
          catch { message.textContent = "Illustration distante indisponible. Affichage de la copie incluse dans le modèle."; }
          if (token !== opening || !target.isConnected || repo !== repository) return;
          const pane = element("div");
          exercise.replaceChildren(pane);
          practice(pane, row.definition, { imageUrl: url, onGrade: (_result, submission) => {
            const receipt = notice();
            const retry = button("Réessayer l’enregistrement", () => send());
            retry.hidden = true;
            receipts.prepend(element("div", {}, receipt, retry));
            async function send() {
              if (retry.disabled || repo !== repository) return;
              retry.disabled = true;
              retry.hidden = true;
              receipt.textContent = "Enregistrement de la tentative…";
              try { await repository.attempt(row.version_id, submission); receipt.textContent = "Tentative formative enregistrée."; }
              catch (error) { receipt.textContent = errorMessage(error); retry.hidden = false; }
              finally { retry.disabled = false; }
            }
            void send();
          } });
          pane.querySelector("input,select,button")?.focus();
        }))));
      if (!rows.length) list.append(element("p", {}, "Aucune question publiée pour ces filtres."));
    }
    course.onchange = chapter.onchange = show;
    show();
  } catch (error) { message.textContent = errorMessage(error); }
}

async function dashboard(target) {
  const message = notice();
  target.replaceChildren(element("h2", {}, "Mes statistiques"),
    element("p", {}, "Indicateurs de pratique formative. Une tentative correspond à la première réponse valide à une variante publiée, avant consultation de la solution."),
    message);
  const pct = rate => rate === null ? "—" : Math.round(rate * 100) + " %";
  try {
    const stats = summarizeAttempts(await repo.attempts());
    if (!target.isConnected) return;
    const by = (label, rows) => element("section", { className: "ma-section" }, element("h3", {}, label),
      rows.length ? element("ul", {}, ...rows.map(row => element("li", {}, row.label + " · " + pct(row.rate) +
        " (" + row.correct + "/" + row.count + ")"))) : element("p", {}, "Aucune tentative."));
    target.append(element("p", {}, stats.count + " réponses · " + stats.correct + " correctes · " + pct(stats.rate) +
      " · Temps moyen " + (stats.averageSeconds === null ? "—" : Math.round(stats.averageSeconds) + " s")),
      by("Par chapitre", stats.chapters), by("Par question", stats.questions), by("Évolution quotidienne (UTC)", stats.days),
      element("section", { className: "ma-section" }, element("h3", {}, "Historique récent"),
        element("ul", {}, ...stats.recent.map(row => element("li", {}, new Date(row.submitted_at).toLocaleString("fr-CA") +
          " · " + row.title + " · " + row.score + "/" + row.max_score)))));
  } catch (error) { message.textContent = errorMessage(error); }
}
void connect();
