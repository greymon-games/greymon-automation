// The Greymon Voice API token lives only in this browser's localStorage, never in world
// data, the module or any repository. Asked for on the first @GoTo click.

const KEY = "gcv.token";

/** The stored token, without asking for one (null if none). */
export function storedToken() {
  return window.localStorage.getItem(KEY);
}

/** The stored token, or prompt the GM for it. Returns null if the GM cancels. */
export async function getToken() {
  const stored = window.localStorage.getItem(KEY);
  if (stored) return stored;

  const value = await foundry.applications.api.DialogV2.prompt({
    window: { title: "Voice bot token" },
    content: `<p>Enter the Greymon Voice API token (API_TOKEN in the bot's .env).
      It is kept in this browser only.</p>
      <input type="password" name="token" autocomplete="off" autofocus>`,
    ok: { label: "Save", callback: (_event, button) => button.form.elements.token.value },
    rejectClose: false,
  });
  const token = (value ?? "").trim();
  if (!token) return null;
  window.localStorage.setItem(KEY, token);
  return token;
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
