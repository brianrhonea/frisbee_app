import { type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { nextInGroup } from "./ui/roving";
import { NavIcon, type NavIconName } from "./NavIcons";

/**
 * One icon button in the message action bar: 40 px to look at, named by
 * [label] (also its tooltip). [children] replace the icon (a chosen reaction).
 */
export function MessageActionButton({
  icon,
  label,
  danger = false,
  children,
  onClick,
  ...rest
}: {
  icon: NavIconName;
  label: string;
  danger?: boolean;
  children?: ReactNode;
  onClick?: () => void;
  "aria-expanded"?: boolean;
  "data-reaction-toggle"?: boolean;
}) {
  return (
    <button type="button" className={`message-action${danger ? " danger" : ""}`} aria-label={label} title={label} onClick={onClick} {...rest}>
      {children ?? <NavIcon name={icon} size={20} />}
    </button>
  );
}

/**
 * The message a tap picked: on a touch screen (no hover) the action bar
 * belongs to that one message (the row's "selected" class, see app.css).
 * A tap on a link, button, field or the bar itself picks nothing.
 */
export function useSelectedMessage() {
  const [selected, setSelected] = useState<string | null>(null);
  function selectRow(e: MouseEvent, id: string) {
    if ((e.target as Element).closest("a, button, input, textarea, video, audio, [role='toolbar']")) return;
    setSelected((s) => (s === id ? null : id));
  }
  return { selected, selectRow };
}

/**
 * The WAI-ARIA toolbar pattern for the message action bar: one Tab stop (the
 * last-focused button, the first at first), Left and Right (Home and End)
 * move within it. Attach `ref`, `onKeyDown` and `onFocus` to the toolbar; the
 * buttons' tabindex is kept in step after every render, so extras passed in
 * (Pin, Report) join in without knowing about it.
 */
export function useRovingToolbar() {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  useLayoutEffect(() => {
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const at = Math.min(active, buttons.length - 1);
    buttons.forEach((b, i) => b.setAttribute("tabindex", i === at ? "0" : "-1"));
  });
  return {
    ref,
    onKeyDown(e: KeyboardEvent<HTMLElement>) {
      const to = nextInGroup(e, "button");
      if (!to) return;
      e.preventDefault();
      to.focus();
    },
    onFocus(e: FocusEvent<HTMLElement>) {
      const buttons = [...e.currentTarget.querySelectorAll("button")];
      const i = buttons.indexOf(e.target as HTMLButtonElement);
      if (i >= 0) setActive(i);
    },
  };
}
