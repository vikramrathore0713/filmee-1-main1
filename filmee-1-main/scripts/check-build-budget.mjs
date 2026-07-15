import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const root = resolve(import.meta.dirname, "..");
const dist = join(root, "dist");
const failures = [];
const notes = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

function read(relativePath) {
  const file = join(dist, relativePath);
  check(existsSync(file), `Missing build artifact: ${relativePath}`);
  return existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
}

function pngDimensions(relativePath) {
  const data = read(relativePath);
  if (data.length < 24 || data.toString("hex", 0, 8) !== "89504e470d0a1a0a") return null;
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

check(existsSync(dist), "dist/ does not exist; run the production build first");

if (existsSync(dist)) {
  const manifest = JSON.parse(read("manifest.webmanifest").toString("utf8"));
  check(manifest.name === "Filmee – Social Cinema", "Manifest name must be the UTF-8 value 'Filmee – Social Cinema'");
  check(manifest.short_name === "Filmee", "Manifest short_name must be Filmee");
  check(manifest.id === "/", "Manifest id must remain stable at /");
  check(manifest.scope === "/", "Manifest scope must be /");
  check(manifest.start_url === "/", "Manifest start_url must be the public root /");
  check(manifest.display === "standalone", "Manifest display must be standalone");
  check(manifest.theme_color === "#080d18", "Manifest theme_color must use Filmee navy");
  check(manifest.background_color === "#080d18", "Manifest background_color must use Filmee navy");

  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  check(icons.some((icon) => icon.sizes === "192x192" && String(icon.purpose).includes("any")), "Manifest is missing its 192px any-purpose icon");
  check(icons.some((icon) => icon.sizes === "512x512" && String(icon.purpose).includes("any")), "Manifest is missing its 512px any-purpose icon");
  check(icons.some((icon) => icon.sizes === "512x512" && String(icon.purpose).includes("maskable")), "Manifest is missing its 512px maskable icon");
  check(JSON.stringify((manifest.shortcuts ?? []).map((shortcut) => shortcut.url)) === JSON.stringify(["/home?source=pwa-shortcut", "/search", "/compose"]), "Manifest shortcuts must be Home, Search, and Compose");

  for (const [file, size] of [
    ["icons/apple-touch-icon.png", 180],
    ["icons/pwa-192x192.png", 192],
    ["icons/pwa-512x512.png", 512],
    ["icons/pwa-maskable-512x512.png", 512],
  ]) {
    const dimensions = pngDimensions(file);
    check(dimensions?.width === size && dimensions?.height === size, `${file} must be an opaque ${size}x${size} PNG`);
  }

  const html = read("index.html").toString("utf8");
  check(html.includes('rel="manifest" href="/manifest.webmanifest"'), "Built HTML must link the web manifest");
  check(html.includes('rel="apple-touch-icon" sizes="180x180"'), "Built HTML must link the Apple touch icon");
  check(html.includes('name="apple-mobile-web-app-capable" content="yes"'), "Built HTML must enable iOS standalone mode");
  check(html.includes('viewport-fit=cover'), "Built HTML viewport must opt into safe-area coverage");

  const worker = read("sw.js").toString("utf8");
  check(worker.includes("index.html"), "Service worker must precache the application shell");
  check(worker.includes("filmee-public-api-v1"), "Service worker must contain the bounded public API cache");
  check(worker.includes("filmee-tmdb-media-v1"), "Service worker must contain the bounded TMDB media cache");
  check(worker.includes("SKIP_WAITING"), "Service worker must support the prompted update lifecycle");

  const entryMatch = html.match(/<script[^>]+type="module"[^>]+src="\/([^"]+\.js)"/);
  check(Boolean(entryMatch), "Could not locate the entry JavaScript in built HTML");

  const assetFiles = readdirSync(join(dist, "assets")).filter((file) => file.endsWith(".js"));
  const gzipKb = (file) => gzipSync(readFileSync(join(dist, "assets", file))).byteLength / 1024;
  if (entryMatch) {
    const entry = basename(entryMatch[1]);
    const size = gzipKb(entry);
    notes.push(`entry ${entry}: ${size.toFixed(1)} KB gzip`);
    check(size <= 180, `Entry JavaScript is ${size.toFixed(1)} KB gzip; budget is 180 KB`);
  }

  const newsFile = assetFiles.find((file) => /^News-.*\.js$/.test(file));
  check(Boolean(newsFile), "Could not locate the lazy News route chunk");
  if (newsFile) {
    const size = gzipKb(newsFile);
    notes.push(`News ${newsFile}: ${size.toFixed(1)} KB gzip`);
    check(size <= 50, `News route is ${size.toFixed(1)} KB gzip; budget is 50 KB`);
  }

  for (const file of assetFiles.filter((name) => !name.startsWith("vendor-"))) {
    const size = gzipKb(file);
    check(size <= 180, `${file} is ${size.toFixed(1)} KB gzip; non-vendor chunk budget is 180 KB`);
  }

  const font = read("fonts/manrope-latin-variable.woff2");
  check(font.byteLength > 0, "Self-hosted Manrope variable font is missing");
  notes.push(`checked ${assetFiles.length} JavaScript chunks and ${statSync(join(dist, "sw.js")).size} byte worker`);
}

if (failures.length) {
  console.error("PWA build contract failed:\n" + failures.map((failure) => `  - ${failure}`).join("\n"));
  process.exitCode = 1;
} else {
  console.log("PWA build contract passed\n" + notes.map((note) => `  - ${note}`).join("\n"));
}
