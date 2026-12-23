import { useMemo } from "react";
import { go, useHashPath } from "../useHashPath";

/** next/navigation for the phone app (swapped in vite.config.mts): the web pages' routes, after the "#". */
export const usePathname = () => useHashPath().split("#")[0];

const router = {
  push: go,
  replace: (path: string) => location.replace(`#${path}`),
  back: () => history.back(),
};
export const useRouter = () => router;

/** The one parameter the pages have: "/dives/x" and "/trips/x" → { id: "x" }. */
export function useParams<T>(): T {
  const id = usePathname().split("/")[2] ?? "";
  return useMemo(() => ({ id: decodeURIComponent(id) }) as T, [id]);
}
