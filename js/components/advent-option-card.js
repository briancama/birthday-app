import { escapeHtml } from "./advent-shared.js";

// One option card. Shared by the day page and the /advent/admin preview so both render the same.
// o = { key, name, detail, amounts[3], how_to, low_impact, equipment[], links[{ label, url }] }
// mode: "pick" (not chosen yet) | "picked" (today's pick, stamped) | "update" (picked, but the
// level/low-impact changed) | "switch" (another option once one is picked)
// stampNow plays the stamp-down animation (the card that was just picked).
const ACTION_LABELS = { pick: "This one", update: "Save change", switch: "Switch to this" };

function optionCardHtml(
  o,
  { level = 1, low = false, preview = false, mode = "pick", stampNow = false } = {}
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
  const howTo =
    o.how_to || o.low_impact || links
      ? `<details class="advent-howto"${preview ? " open" : ""}>
          <summary>How to</summary>
          ${o.how_to ? `<p>${escapeHtml(o.how_to)}</p>` : ""}
          ${o.low_impact ? `<p><strong>Low-impact:</strong> ${escapeHtml(o.low_impact)}</p>` : ""}
          ${links ? `<ul class="advent-howto__links">${links}</ul>` : ""}
        </details>`
      : "";
  const lowToggle = o.low_impact
    ? `<button type="button" class="advent-toggle" data-action="low-impact" data-key="${escapeHtml(o.key)}" aria-pressed="${low}">Low-impact</button>`
    : "";
  const key = escapeHtml(o.key);
  const disabled = preview ? " disabled" : "";
  const action =
    mode === "picked"
      ? ""
      : `<button type="button" class="advent-button" data-action="check-in" data-key="${key}"${disabled}>${
          ACTION_LABELS[mode] || ACTION_LABELS.pick
        }</button>`;
  const isPick = mode === "picked" || mode === "update";
  const stamp = isPick ? `<p class="advent-option__stamp">Today's pick</p>` : "";
  return `
    <article class="advent-option" data-key="${key}" data-mode="${mode}" data-low-impact="${low}"${
      stampNow ? " data-stamp-now" : ""
    }>
      ${stamp}
      <h2 class="advent-option__name">${escapeHtml(o.name || "")}</h2>
      <p class="advent-option__amount">${escapeHtml((o.amounts || [])[level - 1] || "")}</p>
      ${o.detail ? `<p class="advent-option__detail">${escapeHtml(o.detail)}</p>` : ""}
      ${low && o.low_impact ? `<p class="advent-option__low">${escapeHtml(o.low_impact)}</p>` : ""}
      ${chips}
      ${howTo}
      <div class="advent-option__actions">
        ${lowToggle}
        ${action}
      </div>
    </article>`;
}

export { optionCardHtml };
