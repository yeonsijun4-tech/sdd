const BASE = "https://www.csrift.xyz/motions/";

const links = (m) => ({ react: BASE + m.id + "/react.jsx", js: BASE + m.id + "/js.html" });

const steps = (m) => [
  "Inspect the project first: framework, TypeScript or JavaScript, styling system, folder layout, lint and format rules.",
  "Read the source files linked in this prompt in full. Do not rewrite the motion from memory.",
  "Use the React file for React, Next.js or Remix projects. Use the vanilla file for anything else.",
  "Rebuild it as a component or module that follows this project's naming, typing and file placement conventions.",
  "Keep the rendering logic and timing exactly. Expose the CONFIG values (color, speed, size, loop, points) as props or options. Default color is #3CF08A.",
  "Clean up on unmount: cancelAnimationFrame, ResizeObserver.disconnect and AbortController.abort.",
  "Respect prefers-reduced-motion by drawing one static frame.",
  "Mount it where I tell you, or on a small test page if I do not say.",
  "Run the build, type check and lint. Fix what you broke. List every file you changed."
];

const rules = [
  "Write no code comments of any kind.",
  "Add no new dependencies unless unavoidable. If you must, tell me why first.",
  "Keep the MIT notice. Credit line in the README is optional: Based on LIVE. (MIT) https://www.csrift.xyz"
];

const buildPrompt = (k, m) => {
  const L = links(m), n = steps(m).map((s, i) => `${i + 1}. ${s}`).join("\n"), r = rules.map((s) => `- ${s}`).join("\n");
  const fallback = "If you cannot open the links, stop and ask me to paste the file. Do not guess.";
  if (k === "claude") return `<task>
Add the "${m.name}" motion from the LIVE. open motion library (MIT) to this project and adapt it to fit.
</task>

<source>
React: ${L.react}
Vanilla JS: ${L.js}
Description: ${m.desc}
</source>

<steps>
${n}
</steps>

<constraints>
${r}
${fallback}
</constraints>

<done>
Reply with the files changed, where the component is mounted, and the props it exposes.
</done>`;
  if (k === "copilot") return `Add the "${m.name}" motion from the LIVE. open motion library (MIT) to this workspace and adapt it to my project.

#fetch ${L.react}
#fetch ${L.js}

Description: ${m.desc}

@workspace Follow these steps:
${n}

Rules:
${r}
${fallback}

When finished, list the files you changed and how to use the component.`;
  if (k === "cursor") return `Add the "${m.name}" motion from the LIVE. open motion library (MIT) to this project and adapt it to fit.

@Web ${L.react}
@Web ${L.js}

Description: ${m.desc}

Steps:
${n}

Rules:
${r}
${fallback}

Apply the changes directly with Agent, then summarize the files changed.

---
Optional rule file: .cursor/rules/live-motion.mdc
---
description: Rules for adding LIVE. motions to this project
globs: 
alwaysApply: false
---
${rules.map((s) => `- ${s}`).join("\n")}
- Fetch the motion source from ${BASE}<id>/react.jsx before writing anything.
- Expose CONFIG values as props and clean up animation frames, observers and listeners on unmount.`;
  if (k === "codex") return `# Task: add the "${m.name}" LIVE. motion

Add the "${m.name}" motion from the LIVE. open motion library (MIT) to this repository and adapt it to the project.

## Source
- React: ${L.react}
- Vanilla JS: ${L.js}
- Description: ${m.desc}

Fetch them with curl, for example: curl -s ${L.react}

## Steps
${n}

## Rules
${r}
- ${fallback}

## Finish
Print a short summary: files changed, mount location, exposed props, and the commands you ran to verify.`;
  return "";
};

