// ---------- Picture storage ----------
// Normally every photo and picture lives in Cloudflare R2 (the BUCKET binding). While R2 is not
// available on the Cloudflare account, the same files can live in Supabase Storage instead.
//
// Supabase is used when both of these are set on the Worker:
//   SUPABASE_URL          (variable, in wrangler.toml)  e.g. https://xxxx.supabase.co
//   SUPABASE_SERVICE_KEY  (secret, in Cloudflare)       the project's secret / service_role key
// Optional: SUPABASE_BUCKET (default "lamsa-images"). The bucket must be private.
//
// The rest of the Worker keeps calling env.BUCKET.get / put / delete / list exactly as with R2.

export function withStorage(env) {
  if (!(env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY)) return env;
  const e = Object.create(env);
  e.BUCKET = supabaseBucket(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, env.SUPABASE_BUCKET || 'lamsa-images');
  return e;
}

export function supabaseBucket(projectUrl, key, bucket) {
  const base = String(projectUrl).replace(/\/+$/, '') + '/storage/v1';
  const auth = { apikey: key, Authorization: `Bearer ${key}` };
  const path = (k) => String(k).split('/').map(encodeURIComponent).join('/');
  const objectUrl = (k) => `${base}/object/${encodeURIComponent(bucket)}/${path(k)}`;

  async function problem(res, what) {
    const text = (await res.text().catch(() => '')).slice(0, 300);
    return new Error(`Supabase storage ${what} failed (${res.status}): ${text}`);
  }

  return {
    async get(k) {
      const res = await fetch(objectUrl(k), { headers: auth });
      if (res.status === 404) return null;
      if (res.status === 400) {
        // Supabase answers a missing file with 400 and "not_found" in the body.
        const text = await res.text().catch(() => '');
        if (/not.?found/i.test(text)) return null;
        throw new Error(`Supabase storage get failed (400): ${text.slice(0, 300)}`);
      }
      if (!res.ok) throw await problem(res, 'get');
      const type = res.headers.get('Content-Type') || 'application/octet-stream';
      const bytes = await res.arrayBuffer();
      return {
        key: k,
        size: bytes.byteLength,
        httpMetadata: { contentType: type },
        // A fresh stream each time, so callers can read the body more than once (as with tee()).
        get body() { return new Blob([bytes], { type }).stream(); },
        arrayBuffer: async () => bytes.slice(0),
        text: async () => new TextDecoder().decode(bytes),
      };
    },

    async put(k, value, options) {
      const type = (options && options.httpMetadata && options.httpMetadata.contentType) || 'application/octet-stream';
      const res = await fetch(objectUrl(k), {
        method: 'POST',
        headers: { ...auth, 'Content-Type': type, 'x-upsert': 'true' },
        body: value,
      });
      if (!res.ok) throw await problem(res, 'put');
      return { key: k };
    },

    async delete(keys) {
      const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean).map(String);
      if (list.length === 0) return;
      const res = await fetch(`${base}/object/${encodeURIComponent(bucket)}`, {
        method: 'DELETE',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: list }),
      });
      if (!res.ok) throw await problem(res, 'delete');
    },

    // Lists the files directly inside one folder (R2 lists everything under a prefix; the Worker
    // only lists flat folders such as "inputs/", so this is enough).
    async list(opts = {}) {
      const folder = String(opts.prefix || '').replace(/\/+$/, '');
      const limit = Math.min(opts.limit || 1000, 1000);
      const offset = parseInt(opts.cursor || '0', 10) || 0;
      const res = await fetch(`${base}/object/list/${encodeURIComponent(bucket)}`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: folder, limit, offset, sortBy: { column: 'name', order: 'asc' } }),
      });
      if (!res.ok) throw await problem(res, 'list');
      const items = await res.json();
      const objects = items
        .filter((i) => i && i.id)  // folders have no id
        .map((i) => ({ key: folder ? `${folder}/${i.name}` : i.name, uploaded: new Date(i.created_at || i.updated_at || 0) }));
      const truncated = items.length === limit;
      return { objects, truncated, cursor: truncated ? String(offset + items.length) : undefined };
    },
  };
}
