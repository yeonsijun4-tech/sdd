/* Assemble Text — LIVE. Motion · MIT License · © 2026 CSRIFT
 * 사용: <AssembleText text="WELCOME TO LIVE." />
 */
import { useEffect, useState } from "react";

const POOL = "01ABCDEF#$%&*<>/\\{}[]";

export default function AssembleText({ text, perChar = 55, delay = 0, trail = 4, style }) {
  const [shown, setShown] = useState("");
  useEffect(() => {
    let settled = 0, last = 0, raf = 0;
    const started = performance.now() + delay;
    const tick = (now) => {
      if (now >= started) {
        if (now - last >= perChar && settled < text.length) { settled++; last = now; }
        let out = "";
        for (let i = 0; i < text.length; i++) {
          const c = text[i];
          if (i < settled || c === " ") out += c;
          else if (i < settled + trail) out += POOL[(Math.random() * POOL.length) | 0];
          else out += " ";
        }
        setShown(out);
      }
      if (settled < text.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, perChar, delay, trail]);

  return (
    <span
      aria-label={text}
      style={{ fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontWeight: 700, letterSpacing: ".06em", whiteSpace: "pre", ...style }}
    >
      {shown}
    </span>
  );
}
