import { Fragment, useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { useAuth } from "../../app/auth";
import { useRepositories } from "../../app/repositories";
import { AuthLayout, Checking, Notice, Spinner } from "./AuthLayout";
import { PasswordField, TextField } from "./fields";
import { DEMO_ACCOUNTS } from "../../repositories/demo/demoData";
import { passwordError } from "./validation";

/** Sign in with one of the demo accounts. It is the first page. */
export function SignInPage() {
  const { state } = useAuth();

  if (state?.status === "signed-in") return <Navigate to="/" replace />;

  if (!state) {
    return (
      <AuthLayout title="Sign in to your register">
        <Checking>Checking who is signed in…</Checking>
      </AuthLayout>
    );
  }

  return <SignInForm refusedMessage={state.message} />;
}

function SignInForm({ refusedMessage }: { refusedMessage?: string }) {
  const { auth } = useRepositories();
  const { error: checkError, justSignedOut } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(() => auth.remembersSignIn());
  const [errors, setErrors] = useState<{ username?: string; password?: string }>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    // A wrong-looking username cannot be anyone's, but says only that it is required, so the
    // sign-in screen gives nothing away about the rules.
    const found = {
      username: username.trim() ? undefined : "Username is required",
      password: passwordError(password),
    };
    setErrors(found);
    if (found.username || found.password) {
      setMessage(null);
      return;
    }
    setBusy(true);
    setMessage(null);
    const result = await auth.signInWithPassword({ username, password, remember });
    // On success the sign-in check runs again and this page moves on by itself.
    if (!result.ok) {
      setMessage(result.message);
      setBusy(false);
    }
  }

  const refused = message ?? checkError ?? refusedMessage;

  return (
    <AuthLayout title="Sign in to your register" intro="Use your Merx account.">
      {justSignedOut && !refused && (
        <Notice tone="info" title="You are signed out.">
          Sign in again to use the register.
        </Notice>
      )}
      <form onSubmit={(event) => void signIn(event)} noValidate aria-label="Sign in">
        <TextField
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={username}
          onChange={(value) => {
            setUsername(value);
            if (errors.username && value.trim())
              setErrors((now) => ({ ...now, username: undefined }));
          }}
          error={errors.username}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            if (errors.password) setErrors((now) => ({ ...now, password: passwordError(value) }));
          }}
          error={errors.password}
        />
        <label className="remember-field">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />{" "}
          Remember me
        </label>
        <button
          className="submit-button"
          type="submit"
          disabled={busy}
          aria-busy={busy}
        >
          {busy && <Spinner />}
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      {refused && (
        <Notice tone="error" title="Could not sign in.">
          {refused}
        </Notice>
      )}
      <p className="auth-help">
        Demo accounts:{" "}
        {DEMO_ACCOUNTS.map(({ username: name, password: word }, index) => (
          <Fragment key={name}>
            {index > 0 && " · "}
            <strong className="demo-account">
              {name} / {word}
            </strong>
          </Fragment>
        ))}
      </p>
      <p className="auth-help">Forgot your password? Cashiers, ask your shop owner.</p>
    </AuthLayout>
  );
}
