"use client";
import { FirebaseError } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  OAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import {
  joinPersonName,
  passwordMaxLength,
  passwordMinLength,
  passwordProblem,
  personNameLimits,
} from "@stall10/shared";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { authConfigured, emailForUsername, firebaseAuth } from "@/lib/firebase";
import { saveSignUpDetails } from "@/lib/signupAccount";
import { signupDraft } from "@/lib/signupDraft";
import { useAuth } from "./AuthProvider";
import { isSignInCancelled, popupBlockedMessage } from "@/lib/auth_errors";
import { AuthBrand } from "@/components/brand/AuthBrand";
import { AuthShowcase } from "./AuthShowcase";
import { PasswordHints } from "./PasswordHints";
import { localToday, signUpBirthDateProblem } from "./PersonalDetailsForm";
import { SignUpSteps } from "./SignUpSteps";
import { suggestUsername, UsernameField, useUsernameCheck } from "./UsernameField";
import { ErrorNote } from "@/components/StatusViews";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Fields";

/** Firebase's error codes in words. */
function message(e: unknown): string {
  // Closing or cancelling the Google or Apple window isn't an error.
  if (isSignInCancelled(e)) return "";
  const code = e instanceof FirebaseError ? e.code : "";
  // Username sign-in (account-signInEmail) words its own failures.
  // The Functions SDK adds the HTTP status (" [401]"); people don't need it.
  if (code.startsWith("functions/") && e instanceof FirebaseError && e.message) {
    return e.message.replace(/\s*\[\d{3}\]$/, "");
  }
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "That email and password don't match an account.";
    case "auth/email-already-in-use":
      return "There's already an account with that email. Log in instead.";
    case "auth/weak-password":
      return "That password is too weak. Use 8+ characters with a letter and a number.";
    case "auth/invalid-email":
      return "Enter the email address of your account.";
    case "auth/too-many-requests":
      return "Too many tries. Wait a minute and try again.";
    case "auth/popup-blocked":
      return popupBlockedMessage;
    case "auth/unauthorized-domain":
      return "Signing in isn't set up for this web address yet.";
    case "auth/operation-not-allowed":
      return "That way of signing in isn't turned on yet.";
    default:
      return "Something went wrong. Try again.";
  }
}

/** The Google "G" in its brand colours, and the Apple logo in the text colour. */
function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M22.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h5.9a5.05 5.05 0 0 1-2.19 3.3v2.74h3.54c2.07-1.9 3.25-4.7 3.25-8.07z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.54-2.74c-.98.66-2.24 1.05-3.74 1.05-2.87 0-5.3-1.94-6.17-4.55H2.17v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.83 13.9a6.6 6.6 0 0 1 0-4.2V6.86H2.17a11 11 0 0 0 0 9.88l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.4c1.62 0 3.07.56 4.21 1.65l3.15-3.15C17.45 2.1 14.97 1 12 1A11 11 0 0 0 2.17 6.86L5.83 9.7C6.7 7.1 9.13 5.4 12 5.4z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M16.37 12.6c-.03-2.7 2.2-4 2.3-4.06-1.25-1.83-3.2-2.08-3.9-2.11-1.66-.17-3.24.98-4.08.98-.85 0-2.14-.96-3.52-.93-1.81.03-3.48 1.05-4.41 2.67-1.88 3.26-.48 8.1 1.35 10.75.9 1.3 1.97 2.76 3.37 2.7 1.35-.05 1.86-.87 3.5-.87 1.63 0 2.09.87 3.52.84 1.45-.03 2.37-1.32 3.26-2.62 1.03-1.5 1.45-2.96 1.48-3.03-.03-.01-2.84-1.09-2.87-4.32zM13.7 4.64c.74-.9 1.24-2.15 1.1-3.4-1.07.04-2.37.71-3.14 1.61-.69.8-1.29 2.08-1.13 3.3 1.19.09 2.4-.6 3.17-1.51z" />
    </svg>
  );
}

/** Only same-site paths, so a link can't send people elsewhere after signing in. */
function safeNext(next: string | null): string {
  // Not "//host", "/\host" or "/<tab>/host" (browsers drop tabs and new
  // lines, so that is "//host" too): only a path that resolves here.
  if (!next || !next.startsWith("/") || /[\u0000-\u001f\\]/.test(next)) return "/";
  try {
    const here = "https://here.invalid"; // also renders on the server
    const url = new URL(next, here);
    return url.origin === here ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}


/**
 * Log in, or sign up's first step (account details, as in the app's
 * SignUpScreen): name, a username they can change (suggested from the name
 * until they edit it), birthday, email and password. Under 18 is refused
 * before any account exists. Google and Apple skip the form; PersonalGate
 * then asks their name and username ("Your name and username") and, like
 * everyone, the details ("About you").
 */
export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { user } = useAuth();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [username, setUsername] = useState("");
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [birthDate, setBirthDate] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // Log in is two steps: who (1), then the password (2).
  const [step, setStep] = useState<1 | 2>(1);
  // The showcase on step 1 holds still while the identifier field has focus.
  const [idFocused, setIdFocused] = useState(false);
  const signUp = mode === "sign-up";
  const shownUsername = usernameEdited ? username : suggestUsername(joinPersonName(first, last));
  const check = useUsernameCheck(signUp ? shownUsername : "", null);

  // Not while sign-up is still claiming the username.
  useEffect(() => {
    if (user && !busy) router.replace(next);
  }, [user, busy, next, router]);

  if (!authConfigured) {
    return <ErrorNote>Signing in isn&apos;t set up on this copy of the website yet.</ErrorNote>;
  }
  const auth = firebaseAuth()!;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function fail(text: string, field?: string) {
    setError(text);
    if (field) document.getElementById(field)?.focus();
  }

  function logIn() {
    void run(async () => {
      // A username (no @) is swapped for its email by account-signInEmail,
      // which checks the password first, as in the app.
      const id = email.trim();
      const address = id.includes("@") ? id : await emailForUsername(id, password);
      await signInWithEmailAndPassword(auth, address, password);
    });
  }

  function toStep(to: 1 | 2) {
    setStep(to);
    // Changing who is logging in never carries the old password along.
    if (to === 1) setPassword("");
    setError("");
    setNotice("");
    // Focus follows once the field is on screen.
    setTimeout(() => document.getElementById(to === 2 ? "si-password" : "si-id")?.focus(), 0);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!signUp) {
      if (step === 1) {
        if (!email.trim()) return fail("Enter your email or username.", "si-id");
        // A browser (or password manager) that already filled the password: no second step.
        if (password) return logIn();
        // Nothing is looked up here, so the second step says nothing about whether the account exists.
        return toStep(2);
      }
      return logIn();
    }
    if (!first.trim()) return fail("Enter your first name.", "su-first");
    if (!last.trim()) return fail("Enter your last name.", "su-last");
    if (check.status === "empty") return fail("Pick a username.", "su-username");
    if (check.status === "invalid" || check.status === "taken") {
      return fail(check.message ?? "Pick another username.", "su-username");
    }
    if (check.status === "checking") return fail("Still checking that username. Try again in a moment.");
    const ageProblem = signUpBirthDateProblem(birthDate);
    if (ageProblem) return fail(ageProblem, "su-birth");
    if (!email.trim().includes("@")) return fail("Enter your email address.", "su-email");
    const passwordIssue = passwordProblem(password);
    if (passwordIssue) return fail(passwordIssue, "su-password");
    signupDraft.setBirthDate(birthDate);
    signupDraft.setName(first, last);
    void run(async () => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: joinPersonName(first, last) });
      // Email verification (Firebase's own email): writes need it (account gate).
      await sendEmailVerification(cred.user).catch(() => {});
      // Birth date first (sets ageOk, token refreshed), then the username:
      // the API refuses the username without ageOk. Never holds up sign-up:
      // if the birth date isn't saved, the in-memory copy still fills "About
      // you", and the gate asks for the username after it.
      await saveSignUpDetails(cred.user, birthDate, check.handle!);
    });
  }

  const oauth = (
    <div className="auth-oauth">
      <Button
        className="auth-icon-btn"
        aria-label="Continue with Google"
        disabled={busy}
        onClick={() => run(() => signInWithPopup(auth, new GoogleAuthProvider()))}
      >
        <GoogleIcon />
      </Button>
      <Button
        className="auth-icon-btn"
        aria-label="Continue with Apple"
        disabled={busy}
        onClick={() =>
          run(() => {
            const apple = new OAuthProvider("apple.com");
            apple.addScope("email");
            apple.addScope("name");
            return signInWithPopup(auth, apple);
          })
        }
      >
        <AppleIcon />
      </Button>
    </div>
  );

  const alerts = (
    <>
      {error && (
        <ErrorNote>
          {error}
        </ErrorNote>
      )}
      {notice && (
        <p className="form-notice" role="status">
          {notice}
        </p>
      )}
    </>
  );

  if (!signUp) {
    const one = step === 1;
    return (
      <div className="auth-card auth-card-phone">
        <AuthBrand tagline={!one} />
        {one && <AuthShowcase paused={idFocused} />}
        <header className="auth-head">
          <h1>{one ? "Log in" : "Welcome back"}</h1>
        </header>
        <form onSubmit={submit}>
          {/* One form for both steps, and both fields always on the page (the one not in use is off
              screen, never display:none), so Chrome, Safari and iCloud Keychain pair the username with the
              password and can fill both at once. */}
          {!one && (
            <div className="auth-who">
              <span>{email.trim()}</span>
              <button className="link-button small" type="button" disabled={busy} onClick={() => toStep(1)}>
                Change
              </button>
            </div>
          )}
          <div className={one ? undefined : "auth-offscreen"} aria-hidden={one ? undefined : true}>
            <TextField
              id="si-id"
              label="Email or username"
              type="text"
              required={one}
              tabIndex={one ? undefined : -1}
              onFocus={() => setIdFocused(true)}
              onBlur={() => setIdFocused(false)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          <div className={one ? "auth-offscreen" : undefined} aria-hidden={one ? true : undefined}>
            <TextField
              id="si-password"
              label="Password"
              type="password"
              required={!one}
              minLength={one ? undefined : 6}
              tabIndex={one ? -1 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          {!one && (
            <p className="auth-forgot">
              <button
                className="link-button small"
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (!email.trim().includes("@")) throw new FirebaseError("auth/invalid-email", "");
                    await sendPasswordResetEmail(auth, email.trim());
                    setNotice("If there's an account with that email, we've sent a link to reset its password.");
                  })
                }
              >
                Forgot your password?
              </button>
            </p>
          )}
          {alerts}
          <Button variant="primary" type="submit" disabled={busy}>
            {busy ? "Logging in…" : one ? "Continue" : "Log in"}
          </Button>
        </form>
        {one && (
          <>
            <p className="auth-or-small">or continue with</p>
            {oauth}
          </>
        )}
        <p className="auth-alt">
          New to Hylite? <Link href={`/sign-up?next=${encodeURIComponent(next)}`}>Create an account</Link>
        </p>
        <p className="auth-legal">
          <Link href="/terms">Terms of Service</Link> · <Link href="/privacy">Privacy Policy</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="auth-card auth-card-wide">
      <AuthBrand />
      <SignUpSteps at={1} />
      <header className="auth-head">
        <h1>Create your account</h1>
        <p>It&apos;s free. Next we&apos;ll ask a few details about you.</p>
      </header>
      {oauth}
      <p className="auth-or">
        <span>or sign up with email</span>
      </p>
      <form onSubmit={submit} noValidate>
        <div className="form-grid auth-stack">
          <TextField id="su-first" label="First name" value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" maxLength={personNameLimits.first} />
          <TextField id="su-last" label="Last name" value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" maxLength={personNameLimits.last} />
        </div>
        <UsernameField
          inputId="su-username"
          value={shownUsername}
          onChange={(v) => {
            setUsernameEdited(true);
            setUsername(v);
            setError("");
          }}
          check={check}
          hint="Suggested from your name. Change it to anything you like."
        />
        <TextField
          id="su-birth"
          label="Date of birth"
          hint="Only you see it. We ask so we can follow the rules for younger players."
          type="date"
          value={birthDate}
          max={localToday()}
          min="1900-01-01"
          autoComplete="bday"
          onChange={(e) => {
            setBirthDate(e.target.value);
            setError("");
          }}
        />
        <TextField
          id="su-email"
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
        />
        <div className="auth-field">
          <TextField
            id="su-password"
            label="Password"
            type="password"
            minLength={passwordMinLength}
            maxLength={passwordMaxLength}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <PasswordHints password={password} />
        </div>
        {alerts}
        <Button variant="primary" type="submit" disabled={busy}>
          {busy ? "Creating your account…" : "Continue"}
        </Button>
      </form>
      <p className="auth-alt">
        Already have an account? <Link href={`/sign-in?next=${encodeURIComponent(next)}`}>Log in</Link>
        <br />
        By signing up you agree to the <Link href="/terms">Terms of Service</Link> and{" "}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>
    </div>
  );
}
