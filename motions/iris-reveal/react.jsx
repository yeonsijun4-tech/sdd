/* Iris Reveal — LIVE. Motion · MIT License · © 2026 CSRIFT
 * 사용: 화면을 바꿀 때 key를 바꾸면 새 화면이 원형으로 열려요.
 *   <IrisReveal key={route}><Page /></IrisReveal>
 */
const CSS = `
@keyframes live-iris-open{to{clip-path:circle(75% at 50% 50%);transform:scale(1)}}
@keyframes live-iris-ring{to{width:150vmax;height:150vmax;opacity:0}}
@media (prefers-reduced-motion: reduce){.live-iris,.live-iris-ring{animation-duration:1ms!important}}`;

export default function IrisReveal({ children, duration = 900, color = "#3CF08A" }) {
  const ease = "cubic-bezier(.65,0,.35,1)";
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
      <style>{CSS}</style>
      <div
        className="live-iris"
        style={{ position: "absolute", inset: 0, clipPath: "circle(0% at 50% 50%)", transform: "scale(1.12)", animation: `live-iris-open ${duration}ms ${ease} forwards` }}
      >
        {children}
      </div>
      <div
        className="live-iris-ring"
        style={{
          position: "absolute", left: "50%", top: "50%", width: 0, height: 0, borderRadius: "50%",
          border: `1.4px solid ${color}`, transform: "translate(-50%, -50%)", pointerEvents: "none",
          animation: `live-iris-ring ${duration}ms ${ease} forwards`,
        }}
      />
    </div>
  );
}
