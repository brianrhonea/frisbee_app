import { type MouseEvent, type ReactNode, useState } from "react";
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
