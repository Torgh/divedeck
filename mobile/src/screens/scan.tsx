import { frameLoop, QRCanvas, rearCamera } from "qr/dom.js";
import { useEffect, useRef, useState } from "react";
import { type OAuthClient, readClientFile } from "@/lib/driveSignIn";
import { useT } from "@/lib/i18n/useLang";

/** The camera, looking for the code DiveDeck on the PC shows in Settings. Nothing it sees is kept. */
export default function ScanCode({ onClient, onClose }: { onClient: (client: OAuthClient) => void; onClose: () => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onClient);
  const [problem, setProblem] = useState<"scanNoCamera" | "scanOther" | null>(null);
  useEffect(() => {
    found.current = onClient;
  });

  useEffect(() => {
    let closed = false;
    let stop = () => {};
    void (async () => {
      try {
        const camera = await rearCamera(video.current!);
        if (closed) return camera.stop();
        const canvas = new QRCanvas();
        let reading = false;
        const cancel = frameLoop(async () => {
          if (reading) return;
          reading = true;
          // Nothing, or an error, when there is no code in this frame.
          const text = await camera.readFrame(canvas).catch(() => undefined);
          reading = false;
          if (closed || typeof text !== "string" || !text) return;
          const client = readClientFile(text);
          if (!client) return setProblem("scanOther");
          closed = true;
          stop();
          found.current(client);
        });
        stop = () => {
          stop = () => {};
          cancel();
          camera.stop();
        };
      } catch {
        if (!closed) setProblem("scanNoCamera");
      }
    })();
    return () => {
      closed = true;
      stop();
    };
  }, []);

  return (
    <section className="card stack" aria-label={t("phone.scan")}>
      <p style={{ margin: 0 }}>{t("phone.scanHelp")}</p>
      {problem !== "scanNoCamera" && <video ref={video} className="scan-view" muted playsInline autoPlay />}
      {problem && (
        <p className="notice warning" role="alert" style={{ margin: 0 }}>
          {t(`phone.${problem}`)}
        </p>
      )}
      <div className="row">
        <button type="button" className="button" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </section>
  );
}
