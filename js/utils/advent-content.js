// Yeti, Set, Go per-day content: validation for /advent/admin edits and the merge of edited
// content (advent_option_content) over the exercise library. Pure, so it's testable without a DB.
const { EQUIPMENT, DAY_COPY, formatAmount } = require("../constants/advent");

const CONTENT_LIMITS = {
  name: 80,
  detail: 300,
  amount: 120,
  howTo: 1000,
  lowImpact: 500,
  links: 5,
  linkLabel: 80,
  url: 500,
  equipment: 6,
  equipmentItem: 30,
  title: 60,
  subtitle: 200,
};

// { value } with trimmed text or null when blank; { error: true } for non-strings or too long
function cleanText(raw, max) {
  if (raw == null) return { value: null };
  if (typeof raw !== "string") return { error: true };
  const value = raw.trim();
  if (value.length > max) return { error: true };
  return { value: value || null };
}

function cleanUrl(raw) {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > CONTENT_LIMITS.url) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function normalizeOptionContent(body) {
  const src = body && typeof body === "object" ? body : {};
  const L = CONTENT_LIMITS;
  const fail = (error) => ({ error });

  const name = cleanText(src.name, L.name);
  if (name.error || !name.value) return fail(`Add a name (up to ${L.name} characters).`);
  const detail = cleanText(src.detail, L.detail);
  if (detail.error) return fail(`Keep the description under ${L.detail} characters.`);

  if (!Array.isArray(src.amounts) || src.amounts.length !== 3) {
    return fail("Add an amount for each level.");
  }
  const amounts = [];
  for (const raw of src.amounts) {
    const amount = cleanText(raw, L.amount);
    if (amount.error || !amount.value) {
      return fail(`Each level needs an amount (up to ${L.amount} characters).`);
    }
    amounts.push(amount.value);
  }

  const howTo = cleanText(src.how_to, L.howTo);
  if (howTo.error) return fail(`Keep the how-to under ${L.howTo} characters.`);
  const lowImpact = cleanText(src.low_impact, L.lowImpact);
  if (lowImpact.error) return fail(`Keep the low-impact text under ${L.lowImpact} characters.`);

  const rawEquipment = src.equipment == null ? [] : src.equipment;
  if (!Array.isArray(rawEquipment)) return fail("Equipment must be a list.");
  const equipment = [];
  for (const raw of rawEquipment) {
    const item = cleanText(raw, L.equipmentItem);
    if (item.error) return fail(`Keep each equipment item under ${L.equipmentItem} characters.`);
    if (item.value && !equipment.includes(item.value)) equipment.push(item.value);
  }
  if (equipment.length > L.equipment) return fail(`Up to ${L.equipment} equipment items.`);

  const rawLinks = src.links == null ? [] : src.links;
  if (!Array.isArray(rawLinks)) return fail("Links must be a list.");
  const links = [];
  for (const raw of rawLinks) {
    const link = raw && typeof raw === "object" ? raw : {};
    const label = cleanText(link.label, L.linkLabel);
    if (label.error) return fail(`Keep link labels under ${L.linkLabel} characters.`);
    const urlText = typeof link.url === "string" ? link.url.trim() : "";
    if (!label.value && !urlText) continue;
    const url = cleanUrl(urlText);
    if (!url) return fail(`"${urlText || label.value}" isn't a valid http(s) link.`);
    links.push({ label: label.value || new URL(url).hostname.replace(/^www\./, ""), url });
  }
  if (links.length > L.links) return fail(`Up to ${L.links} links.`);

  return {
    value: {
      name: name.value,
      detail: detail.value,
      amounts,
      how_to: howTo.value,
      low_impact: lowImpact.value,
      equipment,
      links,
    },
  };
}

function normalizeDayCopy(body) {
  const src = body && typeof body === "object" ? body : {};
  const title = cleanText(src.title, CONTENT_LIMITS.title);
  if (title.error) return { error: `Keep the title under ${CONTENT_LIMITS.title} characters.` };
  const subtitle = cleanText(src.subtitle, CONTENT_LIMITS.subtitle);
  if (subtitle.error) {
    return { error: `Keep the subtitle under ${CONTENT_LIMITS.subtitle} characters.` };
  }
  return { value: { title: title.value, subtitle: subtitle.value } };
}

// What players see for one option: edited content when saved, otherwise the library exercise.
// `key` stays the schedule's exercise key so check-ins keep working after copy edits.
function toOption(key, exercise, content, slot = null) {
  let base = null;
  if (content) {
    base = {
      name: content.name,
      detail: content.detail,
      amounts: content.amounts,
      how_to: content.how_to,
      low_impact: content.low_impact,
      equipment: content.equipment || [],
      links: content.links || [],
    };
  } else if (exercise) {
    base = {
      name: exercise.name,
      detail: exercise.detail,
      amounts: [1, 2, 3].map((level) => formatAmount(exercise, level)),
      how_to: exercise.how_to,
      low_impact: exercise.low_impact,
      equipment: (exercise.equipment || []).map((e) => EQUIPMENT[e] || e),
      links: [],
    };
  }
  if (!base) return null;
  return { key, slot, ...base, same_all_levels: new Set(base.amounts).size === 1 };
}

// Saved per-day copy, or the default for the day's kind
function resolveDayCopy(dayRow) {
  const defaults = DAY_COPY[dayRow.kind] || {};
  return {
    title: dayRow.title || defaults.title || null,
    subtitle: dayRow.subtitle || defaults.subtitle || null,
  };
}

module.exports = {
  CONTENT_LIMITS,
  normalizeOptionContent,
  normalizeDayCopy,
  toOption,
  resolveDayCopy,
};
