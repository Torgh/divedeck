import { activeBackend, activeStorage } from "@/lib/server/backends";
import { accessToken, googleAccount } from "@/lib/server/cloudAuth";
import { assertLocal, handle, HttpError } from "@/lib/server/http";
import { phoneFileLocation, phoneFileStatus, takeFromPhone } from "@/lib/server/phoneFile";

/** Whether the log is on Google Drive and Google turned the saved sign-in down (expired or revoked). */
async function googleExpired(): Promise<boolean> {
  if (activeStorage() !== "google" || !googleAccount()) return false;
  try {
    await accessToken();
    return false;
  } catch (err) {
    return err instanceof HttpError && err.status === 401;
  }
}

/**
 * How the phone's file is doing, for every page: when it was last written, the last failure, and
 * whether Google's sign-in expired. Each call also saves what the phone sent, if it left a file.
 */
export const GET = handle(async (req) => {
  assertLocal(req);
  const expired = await googleExpired();
  const backend = activeBackend();
  let fromPhoneError: string | null = null;
  if (!expired) {
    try {
      await takeFromPhone(backend);
    } catch (err) {
      fromPhoneError = (err as Error).message;
    }
  }
  return { location: phoneFileLocation(backend), ...(await phoneFileStatus()), googleExpired: expired, fromPhoneError };
});
