// web/blofish/lib/auth.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// Sign-in state for the web app: provider and hook for the current user.

import { createContext, useContext, type ReactNode } from "react";
import type { User } from "@libfish/web/api/types";

interface AuthCtx {
  user: User;
  isAdmin: boolean;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ value, children }: { value: AuthCtx; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
export const AUTH_KEY = ["auth", "status"] as const;
