// Drawing helpers for the worklist. Each takes `t = theme()` first and returns
// a GPUI element; the caller passes data and handlers in, nothing is read here.
import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run } from "herdr";

const ICON = "mods/worklist/icons";

// A status mark, 12px wide. `status`: working, blocked, done or idle.
export function mark(t, status) {
  const box = (el) => h_flex().size(12).flex_none().items_center().justify_center().child(el);
  if (status === "working") return svg(`${ICON}/spinner.svg`).size(12).flex_none().text_color(t.working).spin(900);
  if (status === "blocked") return box(div().size(7).rounded_full().bg(t.blocked));
  if (status === "done") return box(div().size(7).rounded_full().bg(t.ansi2));
  return box(div().size(7).rounded_full().border(1.5).border_color(t.dim));
}

// The program's icon from Herdr's program table: a one-color glyph or a picture.
function programIcon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

// A small rounded chip in the raised colour (the sort toggle, the sub-agent count).
const chip = (t, id, text) =>
  div().id(id).flex_none().px(6).py(1).rounded(5).bg(t.raised).text_size(11).text_color(t.dim)
    .cursor_pointer().hover((s) => s.text_color(t.foreground)).child(text);

// SPACES, the sort chip, and the + that makes a new space.
export function header(t, { sort, onSort, removedEl = null }) {
  return h_flex().flex_none().pl(12).pr(6).pt(6).pb(2).gap(6).items_center()
    .child(div().text_size(11).font_semibold().text_color(t.dim).child("SPACES"))
    .child(div().flex_1())
    .child(chip(t, "wl-sort", `↓ ${sort}`).on_click((_e, cx) => onSort(cx)))
    .when(Boolean(removedEl), (el) => el.child(removedEl))
    .child(div().id("wl-new").size(26).flex_none().flex().items_center().justify_center().rounded(6)
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => run("space.new"))
      .child(svg(`${ICON}/plus.svg`).size(14)));
}

// "N removed", or "Hide removed ▴" when open. Nothing with none removed.
export function removedChip(t, { count, open, onToggle }) {
  if (count === 0) return null;
  return chip(t, "wl-removed", open ? "Hide removed ▴" : `${count} removed`).on_click((_e, cx) => onToggle(cx));
}

// A removed space: dimmed title, days left, and a Restore link.
// row: { id, text, dim, tooltip, daysLeft, color, font, onRestore, onMenu }
export function removedRow(t, row) {
  return h_flex().id(`rm-${row.id}`).h(28).flex_none().mx(6).pl(13).pr(10).gap(6).items_center()
    .border_l(1).border_color(row.color + "66")
    .cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => row.onClick(cx))
    .on_mouse_down("right", (_e, cx) => row.onMenu(cx))
    .child(div().id(`rmt-${row.id}`).flex_shrink(1).min_w(0).truncate().text_color(t.muted)
      .tooltip(row.tooltip)
      .when(Boolean(row.font), (el) => el.font_family(row.font))
      .child(row.text))
    .when(Boolean(row.dim), (el) => el.child(div().flex_none().text_color(t.dim).child(row.dim)))
    .child(div().flex_1())
    .child(div().flex_none().text_size(11).text_color(t.dim).child(`${row.daysLeft}d left`))
    .child(div().id(`rmr-${row.id}`).flex_none().text_size(11).text_color(t.muted)
      .cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); row.onRestore(cx); })
      .child("Restore"));
}

// A space's title row: the project bar, the title, its age; the project chip while hovered.
// row: { id, text, dim, tooltip, machine, age, color, project, selected, chip, font, onClick, onMenu }
export function titleRow(t, row) {
  const back = row.selected ? t.selected : t.chrome;
  const title = div().id(`spt-${row.id}`).flex_shrink(1).min_w(0).truncate().font_semibold().text_color(t.foreground)
    .tooltip(row.tooltip)
    .when(Boolean(row.font), (el) => el.font_family(row.font))
    .child(row.text);
  return h_flex().id(`sp-${row.id}`).relative().h(28).flex_none().pr(10).gap(6).items_center()
    .pl(row.selected ? 12 : 13)
    .border_l(row.selected ? 2 : 1).border_color(row.color)
    .when(row.selected, (el) => el.bg(t.selected))
    .when(!row.selected, (el) => el.hover((s) => s.bg(t.hover)))
    .cursor_pointer()
    .on_click((_e, cx) => row.onClick(cx))
    .on_mouse_down("right", (_e, cx) => row.onMenu(cx))
    .child(title)
    .when(Boolean(row.dim), (el) => el.child(div().flex_none().text_color(t.dim)
      .when(Boolean(row.font), (d) => d.font_family(row.font)).child(row.dim)))
    .when(Boolean(row.machine), (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child(row.machine)))
    .child(div().flex_1())
    .child(div().flex_none().text_size(11).text_color(t.dim).child(row.age))
    // The theme's selected colour may be translucent: chrome first, then it.
    .when(row.chip, (el) => el.child(projectChip(t, { ...row, under: t.chrome, back, right: 32 })));
}

// The project chip, laid over the right end of a title (left of its age) inside a
// `.relative()` row, with the row's own colour behind it so the title fades under.
// c: { project, color, font, under, back, right }
function projectChip(t, c) {
  return div().absolute().right(c.right).top(0).bottom(0).bg(c.under)
    .child(h_flex().h_full().pl(10).items_center().bg(c.back)
      .child(div().px(6).py(1).rounded(4).text_size(11).font_semibold()
        .bg(c.color + "33").text_color(c.color)
        .when(Boolean(c.font), (d) => d.font_family(c.font))
        .child(c.project)));
}

// Fixed heights, so the section knows its size without measuring.
// A card: 7 + 18 + 3 + 16 + 6 + 26 + 8 padding and lines, plus its 1px border each side.
const CARD_H = 86;
const CARD_GAP = 7;
const HEAD_H = 24;

const severity = (t, kind) => (kind === "blocked" ? t.blocked : t.ansi2);

// One hot card: the space's title and the card's age, the agent, and its status block.
// card: { address, kind, age, title: {text, tooltip}, project, color, label, program, font, chip, onOpen, onDismiss }
export function hotCard(t, card) {
  const sev = severity(t, card.kind);
  const done = card.kind === "done";
  const pic = programIcon(card.program, 13, t.muted);
  const line1 = h_flex().relative().h(18).flex_none().gap(6).items_center()
    .child(div().id(`hot-t-${card.address}`).flex_1().min_w(0).truncate().font_bold().text_color(t.foreground)
      .tooltip(card.title.tooltip)
      .when(Boolean(card.font), (el) => el.font_family(card.font))
      .child(card.title.text))
    .child(div().flex_none().text_size(11).text_color(t.dim).child(card.age))
    .when(card.chip, (el) => el.child(projectChip(t, { ...card, under: t.surface, back: t.surface, right: 28 })));
  const line2 = h_flex().h(16).flex_none().gap(6).items_center().mt(3).mb(6).text_size(12).text_color(t.muted)
    .when(Boolean(pic), (el) => el.child(pic))
    .child(div().min_w(0).truncate().child(card.label))
    .when(card.contextPct != null, (el) => el.child(
      div().flex_none().text_color(card.contextColor ?? t.muted).child(`· ${card.contextPct}% [${card.windowSize}]`)));
  const icon = done
    ? mark(t, "done")
    : h_flex().size(14).flex_none().items_center().justify_center().bg(sev + "40")
      .text_size(10).font_bold().text_color(sev).child("!");
  const block = h_flex().h(26).flex_none().gap(7).items_center().px(8).bg(sev + "26").text_size(12)
    .child(icon)
    .child(div().flex_1().min_w(0).font_bold().truncate().text_color(sev).child(card.statusText ?? (done ? "Done" : "Blocked")))
    .when(done, (el) => el.child(div().id(`dismiss-${card.address}`).flex_none().px(7).py(1)
      .border(1).border_color(sev + "59").text_size(11).text_color(t.muted)
      .cursor_pointer().hover((s) => s.bg(sev + "26").text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); card.onDismiss(cx); })
      .child("Dismiss")));
  return v_flex().id(`hot-${card.address}`).h(CARD_H).flex_none().mx(8).mb(CARD_GAP).px(9).pt(7).pb(8)
    .bg(t.surface).border(1).border_color(sev + "59")
    .cursor_pointer().hover((s) => s.border_color(sev + "99"))
    .on_click((_e, cx) => card.onOpen(cx))
    .child(line1).child(line2).child(block);
}

// NEEDS YOU · n and its cards, scrolling within `maxHeight` when given. Nothing with no cards.
export function hotSection(t, cards, { over, maxHeight }) {
  if (cards.length === 0) return null;
  const heading = h_flex().h(HEAD_H).flex_none().gap(8).items_center().px(12)
    .text_size(11).font_semibold().text_color(t.blocked)
    .child(div().flex_none().child(`NEEDS YOU · ${cards.length}`))
    .child(div().flex_1().h(1).bg(t.blocked + "59"));
  // A scroll region has no height of its own (it would collapse), so the cards are
  // drawn plainly while they fit and in a region of the capped height past that.
  const tall = HEAD_H + cards.length * (CARD_H + CARD_GAP);
  const list = typeof maxHeight === "number" && tall > maxHeight
    ? v_flex().id("wl-hot").h(Math.max(0, maxHeight - HEAD_H)).min_h(0).flex_shrink(1).overflow_y_scrollbar()
    : v_flex().flex_none();
  return v_flex().flex_none().child(heading)
    .child(list.children(cards.map((c) => hotCard(t, { ...c, chip: over }))));
}

// The faint continuation of the project bar, holding the agent rows.
// When the space is selected/active, the bar uses the full project colour.
export function agentsBox(t, color, selected, children) {
  return v_flex().flex_none().pt(2).pb(6)
    .pl(selected ? 12 : 13)
    .border_l(selected ? 2 : 1)
    .border_color(selected ? color : color + "4d")
    .children(children);
}

// A single excerpt line: a marker character and truncated text.
function excerptLine(t, id, marker, text) {
  return h_flex().id(id).flex_none().gap(4).items_start()
    .child(div().flex_none().w(12).text_color(t.dim).child(marker))
    .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(text));
}

// The conversation excerpt under an agent row: gap, last human message, then following agent response.
function conversationExcerpt(t, address, flow) {
  if (!flow || (!flow.lastHuman && !flow.followingAgent)) return null;
  const kids = [];
  if (flow.turnsBetween > 0) {
    const s = flow.turnsBetween !== 1 ? "s" : "";
    kids.push(div().id(`ex-g-${address}`).flex_none().pl(16).text_size(10).text_color(t.dim).child(`··· ${flow.turnsBetween} earlier turn${s}`));
  }
  if (flow.lastHuman && !flow.isSingle) {
    kids.push(excerptLine(t, `ex-h-${address}`, "↵", flow.lastHuman));
  }
  if (flow.followingAgent) {
    if (flow.omittedAgentCount > 0) {
      kids.push(div().id(`ex-om-${address}`).flex_none().pl(16).text_size(10).text_color(t.dim).child(`··· ${flow.omittedAgentCount} omitted`));
    }
    kids.push(
      h_flex().id(`ex-a-${address}`).flex_none().gap(4).items_start().ml(2).pl(8).border_l(2).border_color(t.dim + "59")
        .child(div().flex_none().text_size(10).text_color(t.dim).child("claude"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(flow.followingAgent))
    );
  }
  if (kids.length === 0) return null;
  return v_flex().flex_none().pl(25).pr(6).pb(2).gap(1).text_size(11).children(kids);
}

// An agent: mark, name, age; then its program and the sub-agent count.
// row: { address, status, label, idle, age, program, subs, flow, onClick, onSubs }
export function agentRow(t, row) {
  const pic = programIcon(row.program, 13, t.muted);
  const line1 = h_flex().gap(7).items_center().px(6).py(2)
    .child(mark(t, row.status))
    .child(div().flex_1().min_w(0).truncate().text_color(row.idle ? t.muted : t.foreground).child(row.label))
    .when(Boolean(row.age), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(row.age)));
  const parts = [row.model, row.effort].filter(Boolean);
  const detailText = parts.join(" · ") || (row.contextPct != null ? "" : row.program?.name ?? "");
  const bg = row.bgCmds > 0;
  const countText = row.subs > 0 && bg ? `⑂ ${row.subs}  ›_ ${row.bgCmds}` : bg ? `›_ ${row.bgCmds}` : `⑂ ${row.subs}`;
  const line2 = h_flex().gap(6).items_center().pl(25).pr(6).pb(2).text_size(11).text_color(t.dim)
    .when(Boolean(pic), (el) => el.child(pic))
    .child(div().min_w(0).truncate().child(detailText))
    .when(row.contextPct != null, (el) => el.child(
      div().flex_none().text_color(row.contextColor ?? t.dim)
        .child(parts.length > 0 ? ` · ${row.contextPct}% [${row.windowSize}]` : `${row.contextPct}% [${row.windowSize}]`)))
    .child(div().flex_1())
    .when(row.subs > 0 || bg, (el) => el.child(
      chip(t, `subs-${row.address}`, countText).text_size(10.5).px(5)
        .on_click((_e, cx) => { cx.stop_propagation(); row.onSubs(cx); })));
  const excerpt = conversationExcerpt(t, row.address, row.flow);
  return v_flex().id(`ag-${row.address}`).flex_none().cursor_pointer()
    .when(row.focused, (el) => el.bg(t.hover))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => row.onClick(cx))
    .child(line1).child(line2)
    .when(Boolean(excerpt), (el) => el.child(excerpt));
}

// Something an agent started, on a thin rail under it.
// row: { address, status, name, onClick }
export function subRow(t, row) {
  return h_flex().id(`sub-${row.address}`).h(22).flex_none().ml(31).pl(10).pr(6).gap(7).items_center()
    .border_l(1.5).border_color(t.border).text_size(12).text_color(t.muted)
    .cursor_pointer().hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => row.onClick(cx))
    .child(mark(t, row.status))
    .child(svg(`${ICON}/fork.svg`).size(11).flex_none().text_color(t.dim))
    .child(div().flex_1().min_w(0).truncate().child(row.name));
}

// "N more idle ▾", or "Show fewer ▴" when open.
export function moreIdle(t, { id, count, open, onToggle, color }) {
  return div().id(`more-${id}`).flex_none().pl(25).pr(6).py(2).text_size(11).text_color(t.dim)
    .cursor_pointer().hover((s) => s.text_color(color ?? t.foreground))
    .on_click((_e, cx) => onToggle(cx))
    .child(open ? "Show fewer ▴" : `${count} more idle ▾`);
}

// The folded sidebar: the hot count, then one mark per space on its project colour.
// rows: [{ id, status, color, selected, tooltip, onClick }]
export function rail(t, rows, hotCount) {
  return v_flex().flex_none()
    .when(hotCount > 0, (el) => el.child(h_flex().h(26).flex_none().items_center().justify_center()
      .child(div().px(5).rounded(5).bg(t.blocked + "26").text_size(11).font_semibold().text_color(t.blocked).child(String(hotCount)))))
    .children(rows.map((r) => h_flex().id(`sp-${r.id}`).h(26).flex_none().items_center().justify_center()
      .border_l(1).border_color(r.color)
      .when(r.selected, (el) => el.bg(t.selected))
      .when(!r.selected, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(r.tooltip)
      .on_click((_e, cx) => r.onClick(cx))
      .child(mark(t, r.status))));
}
