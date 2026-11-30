/* Terminal Type — LIVE. Motion · MIT License · © 2026 CSRIFT
 * 사용: <TerminalType lines={["> connect live", "> ok"]} />
 */
import { useEffect, useState } from "react";

const CSS = "@keyframes live-caret{50%{opacity:0}}";

export default function TerminalType({ lines, perChar = 40, pause = 350, style }) {
  const [row, setRow] = useState(0);
  const [col, setCol] = useState(0);

  useEffect(() => { setRow(0); setCol(0); }, [lines]);
  useEffect(() => {
    if (row >= lines.length) return;
    const full = col >= lines[row].length;
    const id = setTimeout(() => {
      if (full) { setRow(row + 1); setCol(0); } else setCol(col + 1);
    }, full ? pause : perChar);
    return () => clearTimeout(id);
  }, [row, col, lines, perChar, pause]);

  const caret = <span style={{ display: "inline-block", width: ".6em", background: "currentColor", animation: "live-caret .8s step-end infinite" }}>&nbsp;</span>;
  return (
    <div role="log" aria-live="polite" style={{ font: "14px/1.7 ui-monospace, Menlo, Consolas, monospace", color: "#3CF08A", whiteSpace: "pre", ...style }}>
      <style>{CSS}</style>
      {lines.slice(0, row).map((l, i) => <div key={i}>{l}</div>)}
      {row < lines.length ? <div>{lines[row].slice(0, col)}{caret}</div> : <div>{caret}</div>}
    </div>
  );
}
