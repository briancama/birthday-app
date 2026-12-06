import { escapeHtml } from "./advent-shared.js";

// One option card. Shared by the day page and the /advent/admin preview so both render the same.
// o = { key, name, detail, amounts[3], how_to, low_impact, equipment[], links[{ label, url }] }
// low_impact holds the "Variations" copy (easier/harder ways to do it); the column name is historical.
// mode: "todo" (not checked off) | "done" (checked off, stamped) | "update" (checked off at
// another level than the one showing). readOnly drops the buttons (season over).
// showVariations opens the variations text on the card; showHowTo keeps How to open across
// re-renders. stampNow plays the stamp-down animation.
const ACTION_LABELS = { todo: "Did it", update: "Save level" };

function optionCardHtml(
  o,
  {
    level = 1,
    showVariations = false,
    showHowTo = false,
    preview = false,
    mode = "todo",
    readOnly = false,
    stampNow = false,
  } = {}
) {
  const chips = (o.equipment || []).length
    ? `<ul class="advent-chips">${o.equipment.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>`
    : "";
  const links = (o.links || [])
    .filter((link) => link && link.url)
    .map(
      (link) =>
        `<li><a class="advent-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label || link.url)}</a></li>`
    )
    .join("");
  // Variations copy lives only behind its own toggle, never inside How to
  const howTo =
    o.how_to || links
      ? `<details class="advent-howto"${preview || showHowTo ? " open" : ""}>
          <summary>How to</summary>
          ${o.how_to ? `<p>${escapeHtml(o.how_to)}</p>` : ""}
          ${links ? `<ul class="advent-howto__links">${links}</ul>` : ""}
        </details>`
      : "";
  const variationsToggle = o.low_impact
    ? `<button type="button" class="advent-toggle" data-action="variations" data-key="${escapeHtml(o.key)}" aria-pressed="${showVariations}">Variations</button>`
    : "";
  const key = escapeHtml(o.key);
  const disabled = preview ? " disabled" : "";
  const isDone = mode === "done" || mode === "update";
  let action = "";
  if (!readOnly) {
    const save =
      mode === "done"
        ? ""
        : `<button type="button" class="advent-button" data-action="mark" data-key="${key}"${disabled}>${
            ACTION_LABELS[mode] || ACTION_LABELS.todo
          }</button>`;
    const undo = isDone
      ? `<button type="button" class="advent-link advent-option__undo" data-action="unmark" data-key="${key}">Undo</button>`
      : "";
    action = `${undo}${save}`;
  }
  const stamp = isDone ? `<p class="advent-option__stamp">Done</p>` : "";
  return `
    <article class="advent-option" data-key="${key}" data-mode="${mode}" data-variations="${showVariations}"${
      stampNow ? " data-stamp-now" : ""
    }>
      ${stamp}
      <h2 class="advent-option__name">${escapeHtml(o.name || "")}</h2>
      <p class="advent-option__amount">${escapeHtml((o.amounts || [])[level - 1] || "")}</p>
      ${o.detail ? `<p class="advent-option__detail">${escapeHtml(o.detail)}</p>` : ""}
      ${chips}
      ${howTo}
      ${showVariations && o.low_impact ? `<p class="advent-option__low">${escapeHtml(o.low_impact)}</p>` : ""}
      <div class="advent-option__actions">
        ${variationsToggle}
        ${action}
      </div>
    </article>`;
}

export { optionCardHtml };
