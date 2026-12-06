// Run Sheet messages in the window where the click happened (Slice 14, greymon-platform#20).
//
// Foundry's notifications and dialogs open in the main window. When the GM clicks a control in a
// detached journal window (its own browser window and document), the message is also shown as a
// small toast in that window, and the token prompt opens there. The main window still gets every
// message, as before, so its notification history stays complete.

const TOASTS_ID = "greymon-toasts";

/** How long a toast stays, in ms: errors and warnings stay longer than info. */
export const TOAST_MS = { info: 5000, warn: 8000, error: 8000 };

/** The detached window's document a control sits in, or null when it is in the main window (or
 * there is no control, such as a sound played by a GM tool). */
export function detachedDocument(el, mainDocument = globalThis.document) {
  const doc = el?.ownerDocument;
  return doc && doc !== mainDocument ? doc : null;
}

/** Add a toast to a document. Clicking it, or its time running out, removes it. */
export function showToast(doc, level, text, timers = globalThis) {
  let box = doc.getElementById(TOASTS_ID);
  if (!box) {
    box = doc.createElement("div");
    box.id = TOASTS_ID;
    box.setAttribute("role", "status");
    doc.body.append(box);
  }
  const toast = doc.createElement("div");
  toast.className = `greymon-toast ${level}`;
  toast.textContent = text;
  const remove = () => {
    toast.remove();
    if (!box.childElementCount) box.remove();
  };
  toast.addEventListener("click", remove);
  timers.setTimeout(remove, TOAST_MS[level] ?? TOAST_MS.info);
  box.append(toast);
  return toast;
}

/** Show a message: in the main window always, and in the click's window when it is detached. */
export function notify(level, text, el) {
  ui.notifications[level](text);
  const doc = detachedDocument(el);
  if (doc) showToast(doc, level, text);
}

/** The application whose window holds a control (the journal sheet), for opening a dialog in the
 * same window. Null in the main window, or when Foundry can't place a child window (before V14). */
export function hostApplication(el, apps = globalThis.foundry?.applications?.instances) {
  if (!detachedDocument(el) || !apps) return null;
  for (const app of apps.values()) {
    if (typeof app.renderChild === "function" && app.element?.contains?.(el)) return app;
  }
  return null;
}
