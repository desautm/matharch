import { prepare } from "./engine.mjs";

const bucket = "matharch-illustrations";

export function result(response) {
  if (!response.error) return response.data;
  const { code, message } = response.error;
  const translations = {
    "40001": "Conflit de sauvegarde ou de publication. Rechargez la banque avant de réessayer.",
    "23505": "Un identifiant ou un code existe déjà. Actualisez la banque.",
    "42501": "Cette opération est refusée. Vérifiez votre rôle ou l’état de publication.",
    "22023": "Supabase a refusé les données envoyées.",
  };
  throw Object.assign(new Error(translations[code] ??
    (response.status === 0 || /fetch|network/i.test(message) ? "Connexion à Supabase interrompue. Réessayez." :
      "Supabase n’a pas pu terminer cette opération.")), { code });
}

export function migrationPlan(models, remote) {
  const known = new Map(remote.filter(row => row.local_id).map(row => [row.local_id, row]));
  return models.map(model => ({ model, existing: known.get(model.id) }));
}

export function supabaseRepository(client, actor) {
  const call = async (name, params) => result(await client.rpc(name, params));
  const table = name => client.from(name);
  const files = client.storage.from(bucket);
  async function staging(id, illustration) {
    if (illustration?.type !== "image") return {};
    const match = /^data:(image\/(png|jpeg));base64,([A-Za-z0-9+/]+=*)$/.exec(illustration.data);
    if (!match) throw new Error("L’illustration doit être un PNG ou un JPEG.");
    const [, mime, format, base64] = match;
    const bytes = Uint8Array.from(atob(base64), letter => letter.charCodeAt(0));
    if (bytes.length > 1100000) throw new Error("L’illustration dépasse 1,1 Mo.");
    const path = actor + "/" + id + "/" + crypto.randomUUID() + "." + (format === "png" ? "png" : "jpg");
    result(await files.upload(path, new Blob([bytes], { type: mime }), { contentType: mime, upsert: false }));
    return { path, mime };
  }
  async function save({ id = crypto.randomUUID(), course, expected = null, model, sourceId = null, previous, asset, forceVersion = false }) {
    prepare(model)();
    const unchanged = previous && JSON.stringify({ ...previous, updatedAt: null }) === JSON.stringify({ ...model, updatedAt: null });
    const sameImage = previous?.illustration?.type === "image" && previous.illustration.data === model.illustration?.data;
    const uploaded = sameImage && asset ? { path: asset.storage_path, mime: asset.mime_type } :
      unchanged ? {} : await staging(id, model.illustration);
    return call("ma_save_question", { target: id, course, expected, model, source_id: sourceId,
      asset_path: uploaded.path ?? null, asset_mime: uploaded.mime ?? null, force_version: forceVersion });
  }
  return {
    profile: async () => result(await table("profiles").select("display_name,role").eq("id", actor).single()),
    rename: async display_name => result(await table("profiles").update({ display_name }).eq("id", actor)),
    courses: async () => result(await table("courses").select().eq("owner_id", actor).order("code")),
    createCourse: async course => result(await table("courses").insert(course).select().single()),
    questions: async () => result(await table("questions").select().eq("owner_id", actor).order("title")),
    versions: async id => result(await table("question_versions").select("*, question_assets(storage_path,mime_type)")
      .eq("question_id", id).order("version_number", { ascending: false })),
    catalog: () => call("ma_catalog"),
    save,
    duplicate: (model, course) => save({ course, model: { ...model, title: model.title.slice(0, 190) + " (copie)",
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } }),
    status: (question, action) => call("ma_set_status", {
      target: question.id, expected: question.current_version_id, previous_status: question.status,
      previous_publication: question.published_version_id, action,
    }),
    attempt: (version, submission) => call("ma_record_attempt", {
      attempt: submission.id, target: version, variables: submission.variables, answers: submission.inputs,
      earned: submission.score, possible: submission.max, all_correct: submission.correct, seconds: submission.seconds,
    }),
    async attempts() {
      const rows = [];
      const size = 500;
      // A fixed upper boundary prevents newer submissions from shifting pages during loading.
      const latest = result(await table("attempts").select("submitted_at").eq("student_id", actor)
        .order("submitted_at", { ascending: false }).limit(1));
      if (!latest.length) return rows;
      for (let offset = 0; ; offset += size) {
        const page = result(await table("attempts").select("id,question_id,title,chapter,score,max_score,correct,duration_seconds,submitted_at")
          .eq("student_id", actor).lte("submitted_at", latest[0].submitted_at)
          .order("submitted_at", { ascending: false }).order("id").range(offset, offset + size - 1));
        rows.push(...page);
        if (page.length < size) return rows;
      }
    },
    async imageUrl(path) {
      if (!path) return null;
      return result(await files.createSignedUrl(path, 300)).signedUrl;
    },
  };
}
