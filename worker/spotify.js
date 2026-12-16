// Intermediario de ¿Cuál es, tronco? para leer playlists públicas de Spotify.
// Se pega tal cual en un Cloudflare Worker. Solo lee la página pública de Spotify
// (la misma que se ve al incrustar una playlist) y devuelve título + artista de cada canción.
const ALLOW = ['https://cualestronco.es', 'https://www.cualestronco.es'];
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'es-ES,es;q=0.9' };

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': ALLOW.includes(origin) ? origin : ALLOW[0], 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=1800' };
    const out = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: cors });
    try {
      const src = new URL(req.url).searchParams.get('u') || '';
      const find = t => (t.match(/(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?|spotify:)(playlist|album)[\/:]([A-Za-z0-9]{22})/) || []);
      let [, type, id] = find(src);
      if (!id && /^https:\/\/(spotify\.link|spotify\.app\.link)\//.test(src)) {
        const r = await fetch(src, { redirect: 'follow', headers: UA });
        [, type, id] = find(r.url + ' ' + (await r.text()));
      }
      if (!id) return out({ error: 'enlace' }, 400);
      const r = await fetch(`https://open.spotify.com/embed/${type}/${id}`, { headers: UA, cf: { cacheTtl: 1800 } });
      const html = await r.text();
      const m = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!m) return out({ error: 'formato' }, 502);
      const data = JSON.parse(m[1]);
      let ent = data?.props?.pageProps?.state?.data?.entity;
      if (!ent || !ent.trackList) { // por si Spotify mueve las cosas de sitio
        const walk = o => { if (!o || typeof o !== 'object') return null; if (Array.isArray(o.trackList)) return o; for (const k in o) { const f = walk(o[k]); if (f) return f } return null };
        ent = walk(data);
      }
      if (!ent) return out({ error: 'vacia' }, 404);
      const tracks = (ent.trackList || []).map(x => ({ t: x.title || '', a: String(x.subtitle || '').split(/,\s*/)[0].trim() })).filter(x => x.t && x.a);
      return out({ name: ent.name || ent.title || '', type, n: tracks.length, tracks });
    } catch (e) {
      return out({ error: 'fallo' }, 500);
    }
  }
};
