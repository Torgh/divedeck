import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/useLang";
import { failed, StatusLine } from "./StatusLine";
import { api } from "./useLive";

/** Long enough to walk over with the phone; the code holds a secret, so it doesn't stay on the screen. */
const SHOWN_MS = 3 * 60_000;

/** The OAuth client as a QR code the phone app scans, shown only on request. */
export function PhoneCode() {
  const t = useT();
  const [image, setImage] = useState<string | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  useEffect(() => {
    if (!image) return;
    const timer = setTimeout(() => setImage(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [image]);

  async function show() {
    setFailure(null);
    try {
      setImage((await api<{ image: string }>("/api/storage/phone-code", "POST", {})).image);
    } catch (err) {
      setFailure(err as Error);
    }
  }

  return (
    <div className="stack" style={{ gap: "0.5rem" }}>
      <button type="button" className="button" style={{ alignSelf: "start" }} aria-expanded={!!image} onClick={() => (image ? setImage(null) : void show())}>
        {t(image ? "storage.hideCode" : "storage.showCode")}
      </button>
      {image && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a data: address, nothing to optimise */}
          <img className="phone-code" src={image} alt={t("storage.codeAlt")} width={240} height={240} />
          <p className="muted" style={{ margin: 0 }}>
            {t("storage.codeHelp")}
          </p>
        </>
      )}
      {failure && <StatusLine outcome={failed(failure)} />}
    </div>
  );
}
