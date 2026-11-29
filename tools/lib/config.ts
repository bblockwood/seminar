import { existsSync, renameSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Where the site is served. The room PC opens this; the publish tool polls it with --wait. */
export const SITE_URL = "https://benlockwood.com/onslide";

export const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

/** Codes live only here, outside the repo (SPEC §4.4). ONSLIDE_CONFIG_DIR overrides it for tests. */
export function configDir(): string {
  const override = process.env["ONSLIDE_CONFIG_DIR"];
  if (override) return override;
  const dir = path.join(os.homedir(), ".config", "onslide");
  // The app was called Lectern until 2026-11-29: a folder under that name is moved over, once.
  const old = path.join(os.homedir(), ".config", "lectern");
  if (!existsSync(dir) && existsSync(old)) renameSync(old, dir);
  return dir;
}
