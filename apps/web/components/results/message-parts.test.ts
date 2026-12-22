import assert from "node:assert/strict";
import test from "node:test";

import { fileWords, messageParts } from "./message-parts";

test("text, a drawing, a chart, code and a document stand one below the other", () => {
  const answer = [
    "Here:", "```mermaid", "graph TD", "A-->B", "```", "", "And numbers:", "```vega-lite", "{}", "```",
    "```python", 'print("hi")', "```", "~~~markdown", "# Hello", "~~~", "Done.",
  ].join("\n");
  assert.deepEqual(messageParts(answer), [
    { kind: "text", text: "Here:" },
    { kind: "drawing", source: "graph TD\nA-->B", closed: true },
    { kind: "text", text: "\nAnd numbers:" },
    { kind: "chart", source: "{}", closed: true },
    { kind: "file", file: { kind: "code", lang: "python", source: 'print("hi")' }, closed: true },
    { kind: "file", file: { kind: "document", lang: "markdown", source: "# Hello" }, closed: true },
    { kind: "text", text: "Done." },
  ]);
});

test("a block that is still being written says so", () => {
  assert.deepEqual(messageParts("Look:\n```mermaid\ngraph TD"), [
    { kind: "text", text: "Look:" },
    { kind: "drawing", source: "graph TD", closed: false },
  ]);
  assert.deepEqual(messageParts("```python\n"), [
    { kind: "file", file: { kind: "code", lang: "python", source: "" }, closed: false },
  ]);
});

test("a short block without a language stays in the text", () => {
  const answer = "Type\n```\nnpm start\n```\nand wait.";
  assert.deepEqual(messageParts(answer), [{ kind: "text", text: answer }]);
  const long = `\`\`\`\n${Array.from({ length: 6 }, (_, i) => `line ${i}`).join("\n")}\n\`\`\``;
  assert.equal(messageParts(long)[0].kind, "file");
});

test("nothing of the answer is lost, whatever the model writes", () => {
  for (const answer of ["", "plain", "```", "```\n```", "a\n\n\nb", "```sql\nSELECT 1\n```", "x ```y``` z"]) {
    const back = messageParts(answer)
      .map((p) => (p.kind === "text" ? p.text : p.kind === "file" ? p.file.source : p.source))
      .join("\n");
    for (const word of answer.replace(/```(sql)?/g, " ").split(/\s+/).filter(Boolean)) assert.ok(back.includes(word), `${answer} -> ${word}`);
  }
});

test("a file has a plain name, a length and an ending", () => {
  assert.deepEqual(fileWords({ kind: "code", lang: "py", source: "a\nb" }), { title: "Python code", length: "2 lines", filename: "code.py" });
  assert.deepEqual(fileWords({ kind: "document", lang: "markdown", source: "# Hi" }), { title: "Document", length: "1 line", filename: "document.md" });
  assert.equal(fileWords({ kind: "code", lang: "kotlin", source: "x" }).title, "Kotlin code");
  assert.equal(fileWords({ kind: "code", lang: "", source: "x" }).title, "Text");
});
