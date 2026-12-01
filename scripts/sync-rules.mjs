#!/usr/bin/env node
// Keeps Venom's rules text the same everywhere this repository ships it. The
// text is the Venom server's instructions (INSTRUCTIONS in
// services/mcp/src/guidance.py, Venom monorepo), word for word:
//
//   node scripts/sync-rules.mjs                       update every copy from VENOM.md
//   node scripts/sync-rules.mjs --server <venom-dir>  first copy INSTRUCTIONS into VENOM.md
//   node scripts/sync-rules.mjs --check [--server <venom-dir>]   fail if anything differs
//
// VENOM.md is "# Venom", a blank line and the instructions. The copies:
//   - rules files: their app's frontmatter, then VENOM.md;
//   - plain copies: VENOM.md as it is;
//   - skills/venom/SKILL.md: the instructions right under its "# Venom"
//     heading, before its first "## " section;
//   - platforms/agent-plugin/skills/venom/SKILL.md: the skill as it is.
// venom-full's scripts/sync-skill.mjs copies the skill and VENOM.md from here.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const check = args.includes("--check");
const at = args.indexOf("--server");
const server = at >= 0 ? resolve(args[at + 1] ?? "") : null;

const HEAD = "# Venom\n\n";
const RULES = ["rules/venom.md", "platforms/cursor/venom.md", "platforms/kiro/venom.md", "platforms/windsurf/venom.md"];
const PLAIN = ["platforms/cline/venom.md", "platforms/copilot/copilot-instructions.md"];
const SKILL = "skills/venom/SKILL.md";
const SKILL_COPIES = ["platforms/agent-plugin/skills/venom/SKILL.md"];

const problems = [];
const read = (rel) => readFileSync(join(root, rel), "utf8");
function write(rel, content) {
  if (existsSync(join(root, rel)) && read(rel) === content) return;
  if (check) problems.push(`${rel} is out of date: run node scripts/sync-rules.mjs`);
  else {
    writeFileSync(join(root, rel), content);
    console.log(`updated: ${rel}`);
  }
}

if (server) {
  const source = join(server, "services/mcp/src/guidance.py");
  if (!existsSync(source)) {
    console.error(`No ${source}: pass the path to a Venom monorepo checkout.`);
    process.exit(1);
  }
  // Python's own parser reads the string; nothing of Venom's code runs.
  const PY = String.raw`
import ast, sys
for node in ast.parse(open(sys.argv[1], encoding="utf-8").read()).body:
    if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "INSTRUCTIONS":
        v = node.value
        if isinstance(v, ast.Call) and getattr(v.func, "attr", "") == "join":
            print(v.func.value.value.join(ast.literal_eval(v.args[0])), end="")
        else:
            print(ast.literal_eval(v), end="")
        break
else:
    sys.exit("guidance.py has no INSTRUCTIONS")
`;
  const instructions = execFileSync("python3", ["-I", "-c", PY, source], { encoding: "utf8" });
  write("VENOM.md", HEAD + instructions + "\n");
}

const rules = read("VENOM.md");
if (!rules.startsWith(HEAD)) throw new Error('VENOM.md must start with "# Venom" and a blank line');
const instructions = rules.slice(HEAD.length).trimEnd();

for (const rel of RULES) {
  const front = read(rel).match(/^---\n[\s\S]*?\n---\n\n/)?.[0];
  if (!front) throw new Error(`${rel} has no frontmatter`);
  write(rel, front + rules);
}
for (const rel of PLAIN) write(rel, rules);

const skill = read(SKILL);
const start = skill.indexOf("\n" + HEAD);
const end = skill.indexOf("\n\n## ", start);
if (start < 0 || end < 0) throw new Error(`${SKILL} needs a "# Venom" heading followed by "## " sections`);
const synced = skill.slice(0, start + 1 + HEAD.length) + instructions + skill.slice(end);
write(SKILL, synced);
for (const rel of SKILL_COPIES) write(rel, check ? synced : read(SKILL));

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
