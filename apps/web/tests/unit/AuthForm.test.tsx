import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FirebaseError } from "firebase/app";

const signInWithEmailAndPassword = vi.fn();
const signInWithPopup = vi.fn();
const emailForUsername = vi.fn();
const replace = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/sign-in",
  useRouter: () => ({ push: vi.fn(), replace }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/lib/firebase", () => ({
  authConfigured: true,
  firebaseAuth: () => ({}),
  emailForUsername: (...a: unknown[]) => emailForUsername(...a),
}));
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {},
  OAuthProvider: class {
    addScope() {}
  },
  createUserWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: (...a: unknown[]) => signInWithEmailAndPassword(...a),
  signInWithPopup: (...a: unknown[]) => signInWithPopup(...a),
  updateProfile: vi.fn(),
}));

import { AuthForm } from "@/components/AuthForm";

beforeEach(() => {
  vi.clearAllMocks();
  signInWithEmailAndPassword.mockResolvedValue({});
  signInWithPopup.mockResolvedValue({});
});

const identifier = () => screen.getByLabelText("Email or username") as HTMLInputElement;
const password = () => screen.getByLabelText("Password") as HTMLInputElement;
const offscreen = (el: HTMLElement) => el.closest(".auth-offscreen") !== null;

function toStepTwo(who = "ada@example.com") {
  fireEvent.change(identifier(), { target: { value: who } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("Log in, step 1", () => {
  it("asks for one thing: email or username, with Continue (no visible password)", () => {
    render(<AuthForm mode="sign-in" />);
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument();
    expect(offscreen(identifier())).toBe(false);
    expect(offscreen(password())).toBe(true);
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Forgot your password?" })).toBeNull();
    expect(screen.getByText("or continue with")).toBeInTheDocument();
  });

  it("an empty identifier blocks Continue", () => {
    render(<AuthForm mode="sign-in" />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Welcome back" })).toBeNull();
    expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it("whitespace alone is also refused, with a message", () => {
    render(<AuthForm mode="sign-in" />);
    fireEvent.change(identifier(), { target: { value: "   " } });
    fireEvent.submit(identifier().closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your email or username.");
    expect(screen.queryByRole("heading", { name: "Welcome back" })).toBeNull();
  });

  it("logs in straight away when the browser has already filled the password", async () => {
    render(<AuthForm mode="sign-in" />);
    fireEvent.change(identifier(), { target: { value: "ada@example.com" } });
    fireEvent.change(password(), { target: { value: "hunter22" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(signInWithEmailAndPassword).toHaveBeenCalledWith({}, "ada@example.com", "hunter22"));
  });

  it("Continue checks nothing with the server (no account lookup)", () => {
    render(<AuthForm mode="sign-in" />);
    toStepTwo("someone");
    expect(emailForUsername).not.toHaveBeenCalled();
    expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
  });
});

describe("Log in, step 2", () => {
  it("Continue shows Welcome back, the identifier, a Change button and the password field", () => {
    render(<AuthForm mode="sign-in" />);
    toStepTwo();
    expect(screen.getByRole("heading", { level: 1, name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByText("ada@example.com", { selector: ".auth-who span" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change" })).toBeInTheDocument();
    expect(offscreen(password())).toBe(false);
    expect(screen.getByRole("button", { name: "Forgot your password?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(screen.queryByText("or continue with")).toBeNull();
  });

  it("Change returns to step 1 and keeps the value", () => {
    render(<AuthForm mode="sign-in" />);
    toStepTwo();
    fireEvent.change(password(), { target: { value: "secret1" } });
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument();
    expect(identifier().value).toBe("ada@example.com");
    expect(offscreen(identifier())).toBe(false);
    // The old password is not carried to the next person.
    expect(password().value).toBe("");
  });

  it("keeps a username input (autocomplete=username, with its value) and a current-password input in the one form", () => {
    const { container } = render(<AuthForm mode="sign-in" />);
    toStepTwo("ada@example.com");
    const form = container.querySelector("form")!;
    const user = form.querySelector('input[autocomplete="username"]') as HTMLInputElement;
    expect(user).not.toBeNull();
    expect(user.value).toBe("ada@example.com");
    expect(form.querySelector('input[autocomplete="current-password"]')).not.toBeNull();
    // Off screen, never display:none (password managers skip those).
    expect(user.closest(".auth-offscreen")).not.toBeNull();
    expect(user.closest('[style*="display: none"]')).toBeNull();
  });

  it("logs in with the same call, with a username swapped for its email first", async () => {
    emailForUsername.mockResolvedValue("ada@example.com");
    render(<AuthForm mode="sign-in" />);
    toStepTwo("ada");
    fireEvent.change(password(), { target: { value: "hunter22" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(signInWithEmailAndPassword).toHaveBeenCalledWith({}, "ada@example.com", "hunter22"));
    expect(emailForUsername).toHaveBeenCalledWith("ada", "hunter22");
  });

  it("a failed login shows today's error on step 2", async () => {
    signInWithEmailAndPassword.mockRejectedValue(new FirebaseError("auth/invalid-credential", "x"));
    render(<AuthForm mode="sign-in" />);
    toStepTwo();
    fireEvent.change(password(), { target: { value: "wrong-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That email and password don't match an account.");
    expect(screen.getByRole("heading", { level: 1, name: "Welcome back" })).toBeInTheDocument();
  });
});

describe("Log in, the card", () => {
  it("has round Google and Apple icon buttons that call the existing handlers", async () => {
    render(<AuthForm mode="sign-in" />);
    const google = screen.getByRole("button", { name: "Continue with Google" });
    const apple = screen.getByRole("button", { name: "Continue with Apple" });
    expect(google).toHaveClass("auth-icon-btn");
    expect(google).toHaveTextContent("");
    fireEvent.click(google);
    await waitFor(() => expect(signInWithPopup).toHaveBeenCalledTimes(1));
    fireEvent.click(apple);
    await waitFor(() => expect(signInWithPopup).toHaveBeenCalledTimes(2));
  });

  it("links to Create an account, the Terms and the Privacy Policy", () => {
    render(<AuthForm mode="sign-in" />);
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/sign-up?next=%2F");
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
  });
});

describe("Sign up (look only)", () => {
  it("keeps every field in its order, with Google and Apple as before", () => {
    const { container } = render(<AuthForm mode="sign-up" />);
    expect(screen.getByRole("heading", { level: 1, name: "Create your account" })).toBeInTheDocument();
    const form = container.querySelector("form")!;
    const labels = Array.from(form.querySelectorAll("label")).map((l) => l.textContent?.split("@")[0].trim());
    const order = ["First name", "Last name", "Username", "Date of birth", "Email", "Password"].map((n) =>
      labels.findIndex((l) => l?.startsWith(n)),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Apple" })).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });

  it("stacks first and last name, and keeps the terms line and the Log in link", () => {
    const { container } = render(<AuthForm mode="sign-up" />);
    expect(container.querySelector(".form-grid.auth-stack")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/sign-in?next=%2F");
  });
});
