import { rich } from "@/lib/i18n/rich";
import { useT } from "@/lib/i18n/useLang";

/** Google turned the sign-in down: nothing comes from Drive until the build is made again on the PC. */
export function SignInNotice() {
  const t = useT();
  return (
    <div className="notice warning" role="alert">
      {rich(t("phone.signInNotice"), { b: (s) => <strong>{s}</strong> })}
    </div>
  );
}

/** Where the file comes from, said the same way on every screen that asks for it. */
export function How() {
  const t = useT();
  return <>{rich(t("phone.how"), { b: (s) => <strong>{s}</strong> })}</>;
}
