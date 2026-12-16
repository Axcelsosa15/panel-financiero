import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = spawn(process.execPath, ["server/index.js"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PORT: process.env.PORT || "8787" },
});
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", "5173"], {
  cwd: root,
  stdio: "inherit",
});

function stop() {
  server.kill();
  vite.kill();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
