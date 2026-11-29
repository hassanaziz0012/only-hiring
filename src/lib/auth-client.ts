"use client";

import { createAuthClient } from "better-auth/react";

// By default the client asks the server for the session again every time the tab regains focus. Job seekers
// switch back to the board all day, so that was a request per switch. Sign-in, sign-out and account changes
// still update the session in every tab (better-auth broadcasts them).
export const authClient = createAuthClient({ sessionOptions: { refetchOnWindowFocus: false } });
