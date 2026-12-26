/** An auth call rejects, rather than returning an error, when the request never gets an answer. */
export const OFFLINE = "Couldn't reach the server. Check your connection and try again.";

/** What to say about an auth error that means the same wherever it comes up, or null. */
export function credentialsError(error: { status?: number; code?: string }): string | null {
  if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
  switch (error.code) {
    case "INVALID_EMAIL":
    case "VALIDATION_ERROR":
      return "That doesn't look like an email address.";
    case "PASSWORD_TOO_SHORT":
      return "Use a password of at least 8 characters.";
    case "PASSWORD_TOO_LONG":
      return "Use a password of at most 128 characters.";
  }
  return null;
}
