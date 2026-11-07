// The worklist's right-click menu. Actions that belong to the worklist are handed
// back through shared("worklist.action"); the rest run as Herdr commands.

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { run, props, setShared, closeOverlay, theme } from "herdr";

function menuItem(t, id, text, onClick) {
  return div().id(id).w_full().h(32).flex_none().px(12).flex().items_center()
    .text_size(13).text_color(t.foreground)
    .cursor_pointer().hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onClick(cx))
    .child(text);
}

export default class WorklistMenu extends View {
  init(_props, cx) {
    const p = props();
    this.mode = p?.mode === "removed" ? "removed" : "space";
    this.spaceId = p?.spaceId;
    this.spaceName = p?.spaceName ?? "";
    this.confirming = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  act(type) {
    setShared("worklist.action", { type, id: this.spaceId, at: Date.now() });
    closeOverlay(props()?.overlay);
  }

  render(_cx) {
    const t = theme();
    const items = [];
    if (this.mode === "removed") {
      items.push(menuItem(t, "wlm-restore", "Restore", () => this.act("restore")));
      if (this.confirming) {
        items.push(div().w_full().flex_none().px(12).py(6).text_size(12).text_color(t.muted)
          .child(`Remove now? This closes the space${this.spaceName ? ` "${this.spaceName}"` : ""}.`));
        items.push(menuItem(t, "wlm-confirm", "Confirm", () => this.act("removeNow")));
      } else {
        items.push(menuItem(t, "wlm-remove", "Remove now", (cx) => { this.confirming = true; cx.notify(); }));
      }
    } else {
      items.push(menuItem(t, "wlm-soft", "Soft remove", () => this.act("softRemove")));
      items.push(div().w_full().h(1).flex_none().bg(t.border));
      items.push(menuItem(t, "wlm-rename", "Rename", () => { run("space.rename", { id: this.spaceId }); closeOverlay(props()?.overlay); }));
      items.push(menuItem(t, "wlm-close", "Close", () => { run("space.close", { id: this.spaceId }); closeOverlay(props()?.overlay); }));
    }
    return v_flex().track_focus(this.handle).w_full().py(4).bg(t.chrome).children(items);
  }
}
