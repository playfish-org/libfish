// web/blofish/lib/mutation.ts
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// A mutation hook with toast messages and query-cache invalidation built in.

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useToast } from "./toast";
import { errorMessage } from "@libfish/web/lib/format";

interface Opts<TVars, TData> {
  /** Query keys to invalidate on success. */
  invalidate?: QueryKey[];
  /** Toast on success: a string, or a function of the result. Omit for no toast. */
  success?: string | ((data: TData, vars: TVars) => string | null);
  onSuccess?: (data: TData, vars: TVars) => void;
}

/** useMutation with toast notifications and cache invalidation baked in. */
export function useApiMutation<TVars = void, TData = unknown>(
  fn: (vars: TVars) => Promise<TData>,
  opts: Opts<TVars, TData> = {},
) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation<TData, Error, TVars>({
    mutationFn: fn,
    onSuccess: (data, vars) => {
      for (const key of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: key });
      const msg = typeof opts.success === "function" ? opts.success(data, vars) : opts.success;
      if (msg) toast.success(msg);
      opts.onSuccess?.(data, vars);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}
