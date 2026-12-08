// Cloudflare Worker: returns how many contacts are in the Brevo list.
// Set BREVO_API_KEY (as a Secret) and BREVO_LIST_ID in the Worker's settings.
// Never write the key in this file: the repo is public.
let cached = null;
let cachedAt = 0;

export default {
  async fetch(request, env) {
    if (Date.now() - cachedAt > 15000) {
      const res = await fetch(
        `https://api.brevo.com/v3/contacts/lists/${env.BREVO_LIST_ID}`,
        { headers: { "api-key": env.BREVO_API_KEY } }
      );
      if (res.ok) {
        cached = (await res.json()).uniqueSubscribers;
        cachedAt = Date.now();
      }
    }
    return Response.json(
      { count: cached },
      { headers: { "Access-Control-Allow-Origin": "*" } }
    );
  },
};
