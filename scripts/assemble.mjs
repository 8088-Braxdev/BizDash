// Builds the single deploy folder for bizdash.braxcode.com:
//   /        landing page
//   /app/    customer app (Vite build from app/dist)
//   /admin/  admin panel
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

const landingFiles = [
  "index.html",
  "style.css",
  "script.js",
  "robots.txt",
  "sitemap.xml",
  "legal",
  "logo.png",
  "logo.webp",
  "og-image.jpg",
  "favicon.ico",
  "favicon-16.png",
  "favicon-32.png",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "google3669965cb7e31910.html",
];

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

for (const name of landingFiles) {
  const from = join(root, name);
  if (existsSync(from)) cpSync(from, join(dist, name), { recursive: true });
}

const appDist = join(root, "app", "dist");
if (!existsSync(join(appDist, "index.html"))) {
  console.error("app/dist is missing. Run: npm --prefix app run build");
  process.exit(1);
}
cpSync(appDist, join(dist, "app"), { recursive: true });

cpSync(join(root, "admin"), join(dist, "admin"), {
  recursive: true,
  filter: (source) => !source.includes("/supabase") && !source.endsWith("README.md"),
});

console.log("Ready: dist/ (landing + app/ + admin/)");
