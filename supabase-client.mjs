import config from "./config.mjs";

export function validConfiguration({ url, publicKey }) {
  if (!url && !publicKey) return false;
  const endpoint = new URL(url);
  if (endpoint.origin !== url.replace(/\/$/, "") || endpoint.username || endpoint.password ||
      (endpoint.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(endpoint.hostname))) {
    throw new Error("URL Supabase invalide.");
  }
  if (typeof publicKey !== "string" || !publicKey.startsWith("sb_publishable_")) {
    try {
      const [, payload] = publicKey.split(".");
      if (JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role !== "anon") throw Error();
    } catch {
      throw new Error("Utilisez une clé publique publishable ou anon.");
    }
  }
  return true;
}

export async function connectSupabase() {
  if (!validConfiguration(config)) return null;
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.108.2/+esm");
  return createClient(config.url, config.publicKey, { auth: { flowType: "implicit" } });
}
