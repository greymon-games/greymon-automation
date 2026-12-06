// Sound Search window (GM only): find a sound by name through Greymon Voice's GET /audio/search and
// play it like a @Play button. Opened from the Playlists sidebar, a keybinding, or
// game.modules.get("greymon-automation").api.soundSearch.open(). Logic lives in ./logic.js.

import { MODULE_ID, playSound } from "../run-sheet/actions.js";
import { clearToken, getToken } from "../run-sheet/token.js";
import { KINDS, buildSearchRequest, firstPlayable, makeSearcher, searchView } from "./logic.js";

const TIMEOUT_MS = 5000;

async function search(text, kind) {
  const token = await getToken();
  if (!token) return { noToken: true };
  const { url, init } = buildSearchRequest(game.settings.get(MODULE_ID, "botUrl"), token, text, kind);
  let response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return { networkError: true };
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    /* no JSON body */
  }
  return { status: response.status, body };
}

class SoundSearch extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "greymon-sound-search",
    classes: ["greymon-sound-search"],
    window: { title: "Sound Search", icon: "fa-solid fa-magnifying-glass", resizable: true },
    position: { width: 440, height: 520 },
  };

  rows = [];
  searcher = makeSearcher(search, (text, reply) => this.#show(text, reply));

  async _renderHTML() {
    const options = KINDS.map((k) => `<option value="${k.value}">${k.label}</option>`).join("");
    return `<div class="greymon-sound-search-bar">
        <input type="search" name="q" placeholder="Search sounds by name" autocomplete="off">
        <select name="kind">${options}</select>
      </div>
      <p class="greymon-sound-search-message"></p>
      <ol class="greymon-sound-search-results"></ol>`;
  }

  _replaceHTML(html, content) {
    if (content.querySelector(".greymon-sound-search-bar")) return;   // keep what the GM typed
    content.innerHTML = html;
    const input = content.querySelector("input[name=q]");
    const kind = content.querySelector("select[name=kind]");
    input.addEventListener("input", () => this.searcher.later(input.value, kind.value));
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      const row = firstPlayable(this.rows);
      if (row) playSound(row.path, row.title);
    });
    kind.addEventListener("change", () => this.searcher.now(input.value, kind.value));
    content.querySelector(".greymon-sound-search-results").addEventListener("click", (event) => {
      const item = event.target.closest("li[data-index]");
      const row = item && this.rows[Number(item.dataset.index)];
      if (row?.playable) playSound(row.path, row.title);
    });
    this.searcher.now("", kind.value);
    setTimeout(() => input.focus(), 0);
  }

  #show(text, reply) {
    const view = searchView(text, reply);
    if (view.clearToken) clearToken();
    this.rows = view.rows;
    const content = this.element?.querySelector(".window-content");
    if (!content) return;
    const message = content.querySelector(".greymon-sound-search-message");
    message.textContent = view.message;
    message.classList.toggle("error", view.level === "error");
    const list = content.querySelector(".greymon-sound-search-results");
    list.replaceChildren(...view.rows.map((row, index) => {
      const li = document.createElement("li");
      li.dataset.index = String(index);
      li.classList.toggle("disabled", !row.playable);
      li.title = row.playable ? `Play ${row.path}` : row.note;
      const title = document.createElement("span");
      title.className = "title";
      title.textContent = row.playable ? `▶ ${row.title}` : row.title;
      const detail = document.createElement("span");
      detail.className = "detail";
      detail.textContent = row.note ? `${row.detail} · ${row.note}` : row.detail;
      li.append(title, detail);
      return li;
    }));
  }
}

let app = null;

/** Open (or bring forward) the Sound Search window. GM only. */
export function openSoundSearch() {
  if (!game.user.isGM) {
    ui.notifications.warn("Sound Search: GM only.");
    return null;
  }
  app ??= new SoundSearch();
  app.render({ force: true });
  return app;
}

Hooks.once("init", () => {
  game.keybindings.register(MODULE_ID, "soundSearch", {
    name: "Open Sound Search",
    hint: "Find a sound by name and play it on the Discord audio bots (GM only).",
    editable: [{ key: "KeyS", modifiers: ["Control", "Shift"] }],
    restricted: true,
    onDown: () => {
      openSoundSearch();
      return true;
    },
  });
});

// A "Sound Search" button at the top of the Playlists sidebar, for GM users.
Hooks.on("renderPlaylistDirectory", (_app, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const actions = root?.querySelector(".header-actions");
  if (!actions || actions.querySelector(".greymon-sound-search-open")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "greymon-sound-search-open";
  button.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i> Sound Search`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    openSoundSearch();
  });
  actions.append(button);
});
