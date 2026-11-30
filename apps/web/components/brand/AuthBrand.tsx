import { HyliteMark, HyliteWordmark, hyliteMarkColor } from "./HyliteMark";

/**
 * The small lockup on top of the Log in and Sign up cards: the H, the
 * wordmark (ink on light, white on dark) and one muted line. Sits on the
 * card's own surface in every theme; CSS shows the H in its light or dark
 * colour, as it does for the wordmark. [tagline] false drops the muted line (Log in step 1, where
 * the showcase right below says the same).
 */
export function AuthBrand({ tagline = true }: { tagline?: boolean }) {
  return (
    <div className="auth-brand">
      <HyliteMark className="auth-brand-mark auth-brand-mark-light" color={hyliteMarkColor.light} size={44} />
      <HyliteMark className="auth-brand-mark auth-brand-mark-dark" color={hyliteMarkColor.dark} size={44} />
      <HyliteWordmark height={24} />
      {tagline && <p className="auth-brand-line">Your ultimate teams, schedule and community in one place.</p>}
    </div>
  );
}
