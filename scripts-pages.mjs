import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
const allowed = /^[A-Za-z0-9_-]+\.(js|css|html|woff2|webp|svg|txt)$/;
const files = readdirSync("dist").filter((name) => allowed.test(name));
for (const name of [
  "index.html",
  "password-recovery.html",
  "crown.svg",
  "vazirmatn.woff2",
]) {
  if (!files.includes(name)) throw Error("Missing " + name);
}
const verify = process.argv.includes("--verify");
if (!verify) mkdirSync("site", { recursive: true });
for (const name of files) {
  const src = join("dist", name),
    dest = join("site", name);
  if (verify) {
    if (!existsSync(dest) || !readFileSync(dest).equals(readFileSync(src)))
      throw Error("Run npm run pages to update " + name);
  } else copyFileSync(src, dest);
}
for (const name of readdirSync("site")) {
  if (allowed.test(name) && !files.includes(name)) {
    if (verify) throw Error("Obsolete site asset " + name);
    unlinkSync(join("site", name));
  }
}
