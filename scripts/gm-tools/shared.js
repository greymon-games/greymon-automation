// Small helpers shared by the GM tools. Pure: no Foundry globals.

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escape text for HTML. null and undefined become "". */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** SHA-256 hex of the UTF-8 text: the same fingerprint the sync converter computes. */
export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * A setting a tool can't run without (FR-012). Returns the trimmed value, or throws a message
 * naming the setting. gmTools.run puts the tool's name in front.
 */
export function requireSetting(value, settingLabel) {
  const v = typeof value === "string" ? value.trim() : value;
  if (!v) throw new Error(`set ${settingLabel} in the Greymon Automation settings.`);
  return v;
}
