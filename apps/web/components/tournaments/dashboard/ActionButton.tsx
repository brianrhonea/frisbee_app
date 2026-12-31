import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass, type ButtonVariant } from "@/components/ui/buttonClass";
import "./dashboard.css";

/** One action: a link when it has an href, otherwise a button. Presentational. */
export interface ActionSpec {
  label: string;
  href?: string;
  onClick?: () => void;
  /** Disabled actions stay focusable (aria-disabled) and never fire. */
  disabled?: boolean;
  /** Why it is disabled; callers wire it to aria-describedby. */
  reason?: string;
}

interface Props {
  action: ActionSpec;
  variant?: ButtonVariant;
  className?: string;
  describedBy?: string;
  children?: ReactNode;
}

export function ActionButton({ action, variant = "secondary", className, describedBy, children }: Props) {
  const cls = `${buttonClass({ variant })} dash-action${className ? ` ${className}` : ""}`;
  const disabled = !!action.disabled;
  const content = children ?? action.label;
  if (action.href && !disabled) {
    return (
      <Link href={action.href} className={cls} aria-describedby={describedBy}>
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={cls}
      aria-disabled={disabled || undefined}
      aria-describedby={describedBy}
      onClick={() => {
        if (!disabled) action.onClick?.();
      }}
    >
      {content}
    </button>
  );
}
