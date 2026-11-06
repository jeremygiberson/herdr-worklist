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
export function header(t, { sort, onSort }) {
  return h_flex().flex_none().pl(12).pr(6).pt(6).pb(2).gap(6).items_center()
    .child(div().text_size(11).font_semibold().text_color(t.dim).child("SPACES"))
    .child(div().flex_1())
    .child(chip(t, "wl-sort", `↓ ${sort}`).on_click((_e, cx) => onSort(cx)))
    .child(div().id("wl-new").size(26).flex_none().flex().items_center().justify_center().rounded(6)
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => run("space.new"))
      .child(svg(`${ICON}/plus.svg`).size(14)));
}

// A space's title row: the project bar, the title, its age; the project chip while hovered.
// row: { id, text, dim, tooltip, machine, age, color, project, selected, chip, font, onClick, onMenu }
export function titleRow(t, row) {
  const back = row.selected ? t.selected : t.chrome;
  const title = div().id(`spt-${row.id}`).flex_shrink(1).min_w(0).truncate().font_semibold().text_color(t.foreground)
    .tooltip(row.tooltip)
    .when(Boolean(row.font), (el) => el.font_family(row.font))
    .child(row.text);
  return h_flex().id(`sp-${row.id}`).relative().h(28).flex_none().pl(13).pr(10).gap(6).items_center()
    .border_l(1).border_color(row.color)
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
    // Over the right end of the title, left of the age, with the row's own colour behind it.
    .when(row.chip, (el) => el.child(
      // The theme's selected colour may be translucent: chrome first, then it.
      div().absolute().right(32).top(0).bottom(0).bg(t.chrome)
        .child(h_flex().h_full().pl(10).items_center().bg(back)
          .child(div().px(6).py(1).rounded(4).text_size(11).font_semibold()
            .bg(row.color + "33").text_color(row.color)
            .when(Boolean(row.font), (d) => d.font_family(row.font))
            .child(row.project)))));
}

// The faint continuation of the project bar, holding the agent rows.
export function agentsBox(t, color, children) {
  return v_flex().flex_none().pl(13).pt(2).pb(6).border_l(1).border_color(color + "4d").children(children);
}

// An agent: mark, name, age; then its program and the sub-agent count.
// row: { address, status, label, idle, age, program, subs, onClick, onSubs }
export function agentRow(t, row) {
  const pic = programIcon(row.program, 13, t.muted);
  const line1 = h_flex().gap(7).items_center().px(6).py(2)
    .child(mark(t, row.status))
    .child(div().flex_1().min_w(0).truncate().text_color(row.idle ? t.muted : t.foreground).child(row.label))
    .when(Boolean(row.age), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(row.age)));
  const line2 = h_flex().gap(6).items_center().pl(25).pr(6).pb(2).text_size(11).text_color(t.dim)
    .when(Boolean(pic), (el) => el.child(pic))
    .child(div().min_w(0).truncate().child(row.program?.name ?? ""))
    .child(div().flex_1())
    .when(row.subs > 0, (el) => el.child(
      chip(t, `subs-${row.address}`, `⑂ ${row.subs}`).text_size(10.5).px(5)
        .on_click((_e, cx) => { cx.stop_propagation(); row.onSubs(cx); })));
  return v_flex().id(`ag-${row.address}`).flex_none().cursor_pointer().hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => row.onClick(cx))
    .child(line1).child(line2);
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
