export function authService(client, location = globalThis.location) {
  const redirectTo = new URL(location.pathname, location.origin).href;
  const unwrap = ({ data, error }) => {
    if (error) throw new Error("Authentification indisponible ou demande refusée. Vérifiez vos informations et votre connexion.", { cause: error });
    return data;
  };
  return {
    session: async () => unwrap(await client.auth.getSession()).session,
    subscribe: callback => client.auth.onAuthStateChange((event, session) =>
      setTimeout(() => callback(event, session), 0)).data.subscription,
    register: async (email, password) => unwrap(await client.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })),
    login: async (email, password) => unwrap(await client.auth.signInWithPassword({ email, password })),
    logout: async () => unwrap(await client.auth.signOut({ scope: "local" })),
    recover: async email => unwrap(await client.auth.resetPasswordForEmail(email, { redirectTo })),
    password: async password => unwrap(await client.auth.updateUser({ password })),
  };
}
