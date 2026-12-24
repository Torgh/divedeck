import { NextResponse } from "next/server";
import encodeQR from "qr";
import { clientCode } from "@/lib/driveSignIn";
import { oauthClient } from "@/lib/server/cloudAuth";
import { assertSameOrigin, handle, HttpError } from "@/lib/server/http";

/**
 * The Google OAuth client as a QR code, for the phone to scan instead of typing it. Made only when
 * asked for on this computer, and sent as a picture: the secret is never text on the page. The
 * sign-in itself isn't in it: the phone makes its own.
 */
export const POST = handle(async (req) => {
  assertSameOrigin(req);
  const client = oauthClient();
  if (!client) throw new HttpError(400, "Save the Google OAuth client first.");
  const svg = encodeQR(clientCode({ clientId: client.id, clientSecret: client.secret }), "svg", { border: 4 });
  return NextResponse.json({ image: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` }, { headers: { "Cache-Control": "no-store" } });
});
