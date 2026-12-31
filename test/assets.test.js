import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename, dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");
const indexHtml = readFileSync(join(repoRoot, "index.html"), "utf8");

// Quote-aware tag scanner so '>' inside quoted attributes (e.g. inline SVG
// data URIs in <link rel="icon">) does not terminate the tag early.
const TAG_RE = /<(link|script|meta)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
const ATTR_RE =
  /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const SOCIAL_IMAGE_META_KEYS = new Set([
  "og:image",
  "og:image:url",
  "og:image:secure_url",
  "twitter:image",
  "twitter:image:src",
]);

function isDataUri(value) {
  return /^data:/i.test(value);
}

function isExternalUrl(value) {
  return /^(?:https?:)?\/\//i.test(value);
}

function normalizeLocalPath(raw) {
  return raw.replace(/[?#].*$/, "").replace(/^\/+/, "");
}

function parseAttributes(rawAttrs) {
  const attrs = {};
  for (const match of rawAttrs.matchAll(ATTR_RE)) {
    const name = match[1].toLowerCase();
    const value = (match[2] ?? match[3] ?? match[4] ?? "").trim();
    attrs[name] = value;
  }
  return attrs;
}

/**
 * Scan an HTML document for referenced local static assets:
 * - local <link rel="stylesheet" href="..."> (and local icon links)
 * - local <script src="...">
 * - og:image / twitter:image <meta content="..."> (resolved to repo-root
 *   basename when given an absolute URL, matching the GitHub Pages deploy root)
 *
 * Skips data: URIs, external http(s) hrefs/srcs (such as web fonts), and
 * non-asset meta tags like og:url.
 */
function extractReferencedAssets(html) {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "");
  const stylesheets = [];
  const scripts = [];
  const metaImages = [];
  const icons = [];

  for (const match of withoutComments.matchAll(TAG_RE)) {
    const tag = match[1].toLowerCase();
    const attrs = parseAttributes(match[2]);

    if (tag === "link") {
      const href = attrs.href ?? "";
      if (!href || isDataUri(href) || isExternalUrl(href)) continue;
      const relTokens = (attrs.rel ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      if (relTokens.includes("stylesheet")) {
        stylesheets.push({
          tag: 'link[rel="stylesheet"]',
          raw: href,
          relPath: normalizeLocalPath(href),
        });
      } else if (relTokens.includes("icon")) {
        icons.push({
          tag: 'link[rel="icon"]',
          raw: href,
          relPath: normalizeLocalPath(href),
        });
      }
      continue;
    }

    if (tag === "script") {
      const src = attrs.src ?? "";
      if (!src || isDataUri(src) || isExternalUrl(src)) continue;
      scripts.push({
        tag: "script[src]",
        raw: src,
        relPath: normalizeLocalPath(src),
      });
      continue;
    }

    if (tag === "meta") {
      const key = (attrs.property || attrs.name || "").toLowerCase();
      if (!SOCIAL_IMAGE_META_KEYS.has(key)) continue;
      const content = attrs.content ?? "";
      if (!content || isDataUri(content)) continue;

      let relPath;
      if (isExternalUrl(content)) {
        const normalizedUrl = content.startsWith("//")
          ? `https:${content}`
          : content;
        relPath = basename(new URL(normalizedUrl).pathname);
      } else {
        relPath = normalizeLocalPath(content);
      }

      metaImages.push({
        tag: `meta[${key}]`,
        raw: content,
        relPath,
      });
    }
  }

  return { stylesheets, scripts, metaImages, icons };
}

test("index.html: every referenced local stylesheet, script, and social image resolves on disk", () => {
  const assets = extractReferencedAssets(indexHtml);

  assert.ok(
    assets.stylesheets.length >= 1,
    "expected at least one local stylesheet reference in index.html",
  );
  assert.ok(
    assets.scripts.length >= 1,
    "expected at least one local script reference in index.html",
  );
  assert.ok(
    assets.metaImages.length >= 1,
    "expected at least one og:image or twitter:image reference in index.html",
  );

  const allAssets = [
    ...assets.stylesheets,
    ...assets.scripts,
    ...assets.metaImages,
    ...assets.icons,
  ];

  for (const asset of allAssets) {
    assert.ok(
      asset.relPath.length > 0,
      `${asset.tag} reference ${JSON.stringify(asset.raw)} resolved to an empty path`,
    );
    const fullPath = join(repoRoot, asset.relPath);
    assert.ok(
      existsSync(fullPath) && statSync(fullPath).isFile(),
      `${asset.tag} references missing asset ${JSON.stringify(asset.raw)} (expected file at ${asset.relPath})`,
    );
  }
});

test("asset scanner skips data URIs, external font hrefs, and og:url while resolving local and social-image targets", () => {
  const sample = `
    <head>
      <meta property="og:url" content="https://billyx86.github.io/workspace-portfolio-app/" />
      <meta property="og:image" content="https://billyx86.github.io/workspace-portfolio-app/og-image.png" />
      <meta name="twitter:image" content="https://billyx86.github.io/workspace-portfolio-app/card.png" />
      <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><rect/></svg>" />
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans" rel="stylesheet" />
      <link rel="stylesheet" href="styles.css?v=1" />
      <script src="https://cdn.example.com/analytics.js"></script>
      <script src="app.js"></script>
    </head>
  `;

  const assets = extractReferencedAssets(sample);

  assert.deepEqual(
    assets.stylesheets.map((a) => a.relPath),
    ["styles.css"],
  );
  assert.deepEqual(
    assets.scripts.map((a) => a.relPath),
    ["app.js"],
  );
  assert.deepEqual(
    assets.metaImages.map((a) => a.relPath),
    ["og-image.png", "card.png"],
  );
  assert.deepEqual(assets.icons, []);
});
