import { existsSync } from "node:fs";
import { resolve } from "node:path";

export function mediaBinary(name) {
  const override = process.env[name.toUpperCase() + "_BIN"];
  if (override) return override;
  const root = resolve(".local/media-tools/node_modules");
  const platform = process.platform + "-" + process.arch;
  const candidates = [
    resolve(root, "@" + name + "-installer", platform, name),
    resolve(root, name + "-static", name),
  ];
  return candidates.find((path) => existsSync(path)) || name;
}
