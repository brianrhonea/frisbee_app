import { HyliteMark, HyliteWordmark } from "./HyliteMark";

/** The dark brand panel on top of the Log in and Sign up cards (as in the app). */
export function AuthHero() {
  return (
    <div className="auth-hero">
      <HyliteMark className="auth-hero-mark" color="#A9A3FF" gradientTo="#7F76F2" size={84} />
      <HyliteWordmark tone="white" height={26} />
      <p className="auth-tagline">
        <span aria-hidden="true" />
        MADE TO STAND OUT
        <span aria-hidden="true" />
      </p>
    </div>
  );
}
