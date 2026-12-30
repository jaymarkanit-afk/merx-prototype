// The password checks. Each returns the message to show under the field, or undefined when fine.

export function passwordError(value: string): string | undefined {
  return value ? undefined : "Password is required";
}

/** A new password: at least 8 characters, with letters and numbers, not the username or name. */
export function newPasswordError(
  value: string,
  identity: { username?: string; name?: string } = {},
): string | undefined {
  if (!value) return "Password is required";
  const missing = [
    value.length >= 8 ? null : "at least 8 characters",
    /\p{L}/u.test(value) ? null : "a letter",
    /\d/.test(value) ? null : "a number",
  ].filter((part): part is string => part !== null);
  if (missing.length) return `Add ${missing.join(", ")}`;
  if (new TextEncoder().encode(value).length > 72) return "Use at most 72 characters";
  const lower = value.toLowerCase();
  const same = [identity.username, identity.name].some(
    (part) => part && part.trim() && lower === part.trim().toLowerCase(),
  );
  if (same) return "Password cannot match your username or name";
  return undefined;
}

export function confirmError(password: string, confirm: string): string | undefined {
  if (!confirm) return "Type the password again";
  return confirm === password ? undefined : "Passwords must match exactly";
}
