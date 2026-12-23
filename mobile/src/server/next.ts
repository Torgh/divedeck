/** next/server for the phone app (swapped in vite.config.mts): the little of it the API handlers use. */
export const NextResponse = {
  json: (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), { ...init, headers: { "content-type": "application/json", ...init?.headers } }),
};
