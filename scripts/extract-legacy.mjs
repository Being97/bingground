import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = await readFile(join(root, "index.html"), "utf8");

const style = source.match(/<style>([\s\S]*?)<\/style>/i)?.[1];
const body = source.match(/<body>([\s\S]*?)<script>/i)?.[1];
const runtime = source.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/i)?.[1];

if (!style || !body || !runtime) {
  throw new Error("index.html에서 CSS, 본문 또는 런타임을 찾지 못했습니다.");
}

await mkdir(join(root, "app"), { recursive: true });
await mkdir(join(root, "public", "legacy"), { recursive: true });
await writeFile(join(root, "app", "globals.css"), style.trimStart(), "utf8");
await writeFile(join(root, "public", "legacy", "body.html"), body.trim(), "utf8");
await writeFile(
  join(root, "public", "legacy", "runtime.js"),
  `/* Generated from index.html by scripts/extract-legacy.mjs. */\n${runtime.trim()}\n`,
  "utf8",
);

console.log("기존 UI/CSS/런타임을 Next.js 호환 자산으로 분리했습니다.");
