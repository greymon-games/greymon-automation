// Sound Search logic with no Foundry globals, so it can be unit-tested (npm test).
//
// The window asks Greymon Voice's GET /audio/search for sounds by name and plays a clicked one
// through the same path as a @Play button. See specs/013-sound-search in greymon-platform.

/** The kind list, in the order the window shows it. */
export const KINDS = Object.freeze([
  { value: "all", label: "All" },
  { value: "ambience", label: "Ambience" },
  { value: "music", label: "Music" },
  { value: "effects", label: "Effects" },
  { value: "dialogue", label: "Dialogue" },
]);

/** Wait this long after the last key before searching. */
export const SEARCH_DELAY_MS = 250;

export const SEARCH_LIMIT = 50;

/** The fetch() arguments for GET /audio/search. */
export function buildSearchRequest(botUrl, token, text, kind = "all", limit = SEARCH_LIMIT) {
  const params = new URLSearchParams({ q: (text ?? "").trim(), kind: kind || "all", limit: String(limit) });
  return {
    url: `${String(botUrl).replace(/\/+$/, "")}/audio/search?${params}`,
    init: { method: "GET", headers: { Authorization: `Bearer ${token}` } },
  };
}

const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label]));

/** One result as the window shows it. */
export function resultRow(result) {
  const kind = KIND_LABEL[result.kind] ?? result.kind;
  const what = result.playlist ? `${kind} playlist` : kind;
  return {
    title: result.title,
    detail: result.folder ? `${what} · ${result.folder}` : what,
    path: result.path,
    playable: result.playable !== false,
    note: result.playable === false ? (result.message || "Not playable") : "",
  };
}

/**
 * What the window shows for a search reply.
 * @param {{status:number, body:object|null}|{networkError:true}|{noToken:true}} result
 * @returns {{rows:object[], message:string, level:"info"|"error", clearToken:boolean}}
 */
export function searchView(text, result) {
  const none = { rows: [], clearToken: false };
  if (result.networkError) return { ...none, level: "error", message: "Voice bot not running" };
  if (result.noToken) return { ...none, level: "error", message: "No voice bot token. Type again to enter it." };
  const { status, body } = result;
  if (status === 401) {
    return { ...none, clearToken: true, level: "error",
      message: "Token rejected. You will be asked for it again on the next search." };
  }
  if (status === 404) {
    return { ...none, level: "error", message: "This Greymon Voice has no sound search yet. Update it." };
  }
  if (status !== 200) {
    const reason = body?.error || `HTTP ${status}`;
    return { ...none, level: "error", message: status >= 500 ? `Voice bot error: ${reason}` : `Search failed: ${reason}` };
  }
  const rows = (body?.results ?? []).map(resultRow);
  if (!rows.length) {
    const typed = (text ?? "").trim();
    return { ...none, level: "info", message: typed ? `No sounds match "${typed}".` : "No sounds of this kind." };
  }
  const message = body.truncated ? `Showing the first ${rows.length}. Type more to narrow.` : "";
  return { rows, clearToken: false, level: "info", message };
}

/** The first row a click (or Enter) can play, or null. */
export function firstPlayable(rows) {
  return rows.find((r) => r.playable) ?? null;
}

/**
 * Search as the GM types: wait `delay` ms after the last call, run `search(text, kind)`, and pass its
 * reply to `show` only if no later search has started since (the latest reply wins).
 * Timers are injectable for tests.
 */
export function makeSearcher(search, show, { delay = SEARCH_DELAY_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer = null;
  let latest = 0;
  const run = async (text, kind) => {
    const id = ++latest;
    const reply = await search(text, kind);
    if (id === latest) show(text, reply);
  };
  return {
    /** Search after the delay, replacing any search not yet sent. */
    later(text, kind) {
      if (timer) clearTimer(timer);
      timer = setTimer(() => {
        timer = null;
        run(text, kind);
      }, delay);
    },
    /** Search now (opening the window, changing the kind). */
    now(text, kind) {
      if (timer) clearTimer(timer);
      timer = null;
      return run(text, kind);
    },
  };
}
