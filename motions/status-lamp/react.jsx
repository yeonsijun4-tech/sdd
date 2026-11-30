/* Status Lamp — LIVE. Motion · MIT License · © 2026 CSRIFT
 * 사용: <StatusLamp status="sync" />  (ok | sync | warn | error)
 */
const COLORS = { ok: "#3CF08A", sync: "#3CF08A", warn: "#F2A541", error: "#FF5A4E" };
const LABELS = { ok: "정상", sync: "동기화 중", warn: "경고", error: "끊김" };
const CSS = `@keyframes live-lamp-blink{from{opacity:1}to{opacity:.2}}
@media (prefers-reduced-motion: reduce){.live-lamp-sync{animation:none!important;opacity:.6}}`;

export default function StatusLamp({ status = "ok", size = 10 }) {
  return (
    <>
      <style>{CSS}</style>
      <span
        role="img"
        aria-label={LABELS[status]}
        className={status === "sync" ? "live-lamp-sync" : undefined}
        style={{
          display: "inline-block", width: size, height: size, borderRadius: "50%",
          background: COLORS[status],
          animation: status === "sync" ? "live-lamp-blink .9s linear infinite alternate" : undefined,
        }}
      />
    </>
  );
}
