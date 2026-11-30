// Tabbed leaderboards (Overall / Distance / Style) for the ski game-over card and
// /advent/ski/leaderboard. Renders from the buildSkiPayload() shape; text only.

export const BOARDS = [
  { key: "score", label: "Overall", blurb: "Distance + style in one run" },
  { key: "distance", label: "Distance", blurb: "Furthest single run" },
  { key: "style", label: "Style", blurb: "Most style points in one run" },
];

export const fmt = (n) => Math.floor(n).toLocaleString("en-US");
export const formatValue = (board, n) => (board === "distance" ? `${fmt(n)} m` : fmt(n));

let uid = 0;

// Mounts tabs + list into `root`. Returns { update(data), setActive(key), cleanup() }.
export function mountBoards(root, data, { active = "score" } = {}) {
  const id = `ski-boards-${++uid}`;
  let current = data;
  let selected = active;

  root.replaceChildren();
  root.classList.add("ski-boards");
  const tabs = document.createElement("div");
  tabs.className = "ski-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Leaderboards");
  const panel = document.createElement("div");
  panel.className = "ski-tabpanel";
  panel.id = `${id}-panel`;
  panel.setAttribute("role", "tabpanel");
  root.append(tabs, panel);

  const buttons = BOARDS.map(({ key, label }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ski-tab";
    button.id = `${id}-${key}`;
    button.dataset.board = key;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", panel.id);
    button.textContent = label;
    tabs.append(button);
    return button;
  });

  const render = () => {
    const board = BOARDS.find((b) => b.key === selected) || BOARDS[0];
    buttons.forEach((button) => {
      const on = button.dataset.board === board.key;
      button.setAttribute("aria-selected", String(on));
      button.tabIndex = on ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", `${id}-${board.key}`);

    const blurb = document.createElement("p");
    blurb.className = "ski-board__blurb";
    blurb.textContent = board.blurb;

    const list = document.createElement("ol");
    list.className = "ski-board";
    const rows = (current.boards && current.boards[board.key]) || [];
    if (!rows.length) {
      const li = document.createElement("li");
      li.className = "ski-board__empty";
      li.textContent = "No runs yet. Be the first!";
      list.append(li);
    }
    for (const row of rows) {
      const li = document.createElement("li");
      li.classList.toggle("is-me", row.is_me);
      const place = document.createElement("span");
      place.className = "ski-board__place";
      place.textContent = row.place;
      const name = document.createElement("span");
      name.className = "ski-board__name";
      name.textContent = row.name;
      const value = document.createElement("span");
      value.className = "ski-board__score";
      value.textContent = formatValue(board.key, row.value);
      li.append(place, name, value);
      list.append(li);
    }

    const parts = [blurb, list];
    const me = current.me;
    if (me && me.best && me.ranks) {
      const mine = document.createElement("p");
      mine.className = "ski-board__me";
      mine.textContent = `You: #${me.ranks[board.key]} · ${formatValue(board.key, me.best[board.key])}`;
      parts.push(mine);
    }
    panel.replaceChildren(...parts);
  };

  const onClick = (e) => {
    const button = e.target.closest(".ski-tab");
    if (!button) return;
    selected = button.dataset.board;
    render();
  };
  // Arrow keys move between tabs
  const onKey = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    const i = BOARDS.findIndex((b) => b.key === selected);
    const next = BOARDS[(i + (e.key === "ArrowRight" ? 1 : -1) + BOARDS.length) % BOARDS.length];
    selected = next.key;
    render();
    buttons.find((b) => b.dataset.board === selected).focus();
  };
  tabs.addEventListener("click", onClick);
  tabs.addEventListener("keydown", onKey);
  render();

  return {
    update(next) {
      current = next;
      render();
    },
    setActive(key) {
      selected = key;
      render();
    },
    cleanup() {
      tabs.removeEventListener("click", onClick);
      tabs.removeEventListener("keydown", onKey);
    },
  };
}
