// Đóng gói quy tắc chấm của web cho máy chủ. Chạy lại mỗi khi sửa src/lib.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const MAIN = `import { run } from "./server-rules";
let raw = "";
process.stdin.setEncoding("utf8").on("data", (c) => { raw += c; }).on("end", () => process.stdout.write(JSON.stringify(run(JSON.parse(raw)))));`;
export const bundle = (write) => build({ stdin: { contents: MAIN, resolveDir: at("../src/lib"), loader: "ts" }, outfile: at("../../backend/rules/rules.mjs"),
  bundle: true, platform: "node", format: "esm", target: "node22", charset: "utf8", legalComments: "none", write, banner: { js: "// Tạo tự động từ web/src/lib. Đừng sửa tay, chạy: npm run build:rules" } });
if (process.argv[1] === fileURLToPath(import.meta.url)) await bundle(true);
