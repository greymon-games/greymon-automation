// Audit Token Display (GM, read-only): whispers the GMs a table of every actor whose prototype token
// doesn't show its name and bars "Always for Everyone", so they can be fixed.

import { auditActors, auditHtml } from "./logic.js";

export default async function auditTokenDisplay() {
  const modes = CONST.TOKEN_DISPLAY_MODES;
  const actors = game.actors.contents.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    folder: a.folder?.name ?? "",
    displayName: a.prototypeToken.displayName,
    displayBars: a.prototypeToken.displayBars,
  }));
  const off = auditActors(actors, modes);
  await ChatMessage.create({
    whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
    content: auditHtml(off, game.actors.size, modes),
  });
  return undefined;
}
