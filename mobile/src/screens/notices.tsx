import { rich } from "@/lib/i18n/rich";
import { useT } from "@/lib/i18n/useLang";

/** Signing in to Google again, in the phone's browser. */
export function ReconnectButton({ onReconnect, reconnecting, primary }: { onReconnect: () => void; reconnecting: boolean; primary?: boolean }) {
  const t = useT();
  return (
    <button type="button" className={`button ${primary ? "primary" : ""}`} onClick={onReconnect} disabled={reconnecting}>
      {reconnecting ? t("phone.reconnectWaiting") : t("phone.reconnect")}
    </button>
  );
}

/** Google turned the sign-in down: nothing comes from Drive until the diver signs in again. */
export function SignInNotice({ onReconnect, reconnecting }: { onReconnect?: () => void; reconnecting: boolean }) {
  const t = useT();
  return (
    <div className="notice warning stack" role="alert">
      <span>{rich(t("phone.signInNotice"), { b: (s) => <strong>{s}</strong> })}</span>
      {onReconnect && (
        <div className="row">
          <ReconnectButton onReconnect={onReconnect} reconnecting={reconnecting} primary />
        </div>
      )}
    </div>
  );
}

/** Where the file comes from, said the same way on every screen that asks for it. */
export function How() {
  const t = useT();
  return <>{rich(t("phone.how"), { b: (s) => <strong>{s}</strong> })}</>;
}
