// The Greymon Voice API token lives only in this browser's localStorage, never in world
// data, the module or any repository. Asked for on the first @GoTo click.

import { hostApplication } from "./feedback.js";

const KEY = "gcv.token";

/** The stored token, without asking for one (null if none). */
export function storedToken() {
  return window.localStorage.getItem(KEY);
}

const PROMPT = {
  window: { title: "Voice bot token" },
  content: `<p>Enter the Greymon Voice API token (API_TOKEN in the bot's .env).
    It is kept in this browser only.</p>
    <input type="password" name="token" autocomplete="off" autofocus>`,
};
const readToken = (_event, button) => button.form.elements.token.value;

/** The stored token, or prompt the GM for it. Returns null if the GM cancels. With the clicked
 * control, a click in a detached journal window opens the prompt in that window (Slice 14). */
export async function getToken(el) {
  const stored = window.localStorage.getItem(KEY);
  if (stored) return stored;

  const value = await promptForToken(hostApplication(el));
  const token = (value ?? "").trim();
  if (!token) return null;
  window.localStorage.setItem(KEY, token);
  return token;
}

/** Ask for the token: as a child of the detached journal sheet, so it opens in that window, or as
 * a normal dialog in the main window. Resolves to the typed value, or null if closed. */
function promptForToken(host) {
  const { DialogV2 } = foundry.applications.api;
  if (!host) return DialogV2.prompt({ ...PROMPT, ok: { label: "Save", callback: readToken }, rejectClose: false });
  return new Promise((resolve) => {
    let value = null;
    const dialog = new DialogV2({
      ...PROMPT,
      buttons: [{ action: "ok", label: "Save", default: true, callback: readToken }],
      submit: (result) => { value = result; },
    });
    dialog.addEventListener("close", () => resolve(value), { once: true });
    host.renderChild(dialog, { force: true }).catch((err) => {
      console.error("greymon-automation | token prompt in the detached window", err);
      resolve(DialogV2.prompt({ ...PROMPT, ok: { label: "Save", callback: readToken }, rejectClose: false }));
    });
  });
}

export function clearToken() {
  window.localStorage.removeItem(KEY);
}

/** Settings menu entry: "Reset voice bot token". Opening it clears the token. */
export class ResetTokenMenu extends foundry.applications.api.ApplicationV2 {
  async render() {
    clearToken();
    ui.notifications.info("Voice bot token cleared. You will be asked for it on the next click.");
    return this;
  }
}
