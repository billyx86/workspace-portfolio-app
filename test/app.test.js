import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  escapeHtml,
  safeCssValue,
  renderProjectsHtml,
  renderExperienceHtml,
  renderSkillsHtml,
  greetingFor,
  CONTACT_RECIPIENT,
  validateContactForm,
  buildMailtoLink,
} from "../app.js";
import { projects, experience, skills } from "../data.js";

const here = dirname(fileURLToPath(import.meta.url));
const indexHtml = readFileSync(join(here, "..", "index.html"), "utf8");
const appJs = readFileSync(join(here, "..", "app.js"), "utf8");

test("escapeHtml neutralises markup and quotes", () => {
  assert.equal(
    escapeHtml(`<script>alert('x')&"</script>`),
    "&lt;script&gt;alert(&#39;x&#39;)&amp;&quot;&lt;/script&gt;",
  );
});

test("safeCssValue accepts css values, rejects injection-prone ones", () => {
  assert.equal(safeCssValue("rgba(232,255,106,0.22)"), "rgba(232,255,106,0.22)");
  assert.equal(safeCssValue("85%"), "85%");
  assert.equal(safeCssValue("bad; background:url(x)"), "transparent");
  assert.equal(safeCssValue('a"b'), "transparent");
  assert.equal(safeCssValue("a\\b"), "transparent");
  assert.equal(safeCssValue("ok-value", "x"), "ok-value");
  assert.equal(safeCssValue("a;b", "fallback"), "fallback");
});

test("renderProjectsHtml escapes hostile data and css values", () => {
  const evil = [
    {
      ...projects[0],
      title: "<img src=x onerror=alert(1)>",
      glow: "rgb(0,0,0); background:url(https://evil.example)",
      stack: ['"><script>'],
    },
  ];
  const html = renderProjectsHtml(evil);
  assert.ok(!html.includes("<img src=x"), "raw hostile tag leaked");
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!html.includes("; background:url"), "css injection leaked");
  assert.ok(!html.includes("<script>"));
  assert.equal(html.match(/<article class="project"/g).length, 1);
});

test("renderProjectsHtml renders every shipped project", () => {
  const html = renderProjectsHtml();
  assert.equal(html.match(/<article class="project"/g).length, projects.length);
  for (const p of projects) assert.ok(html.includes(p.title), `missing ${p.title}`);
});

test("renderExperienceHtml and renderSkillsHtml cover + escape data", () => {
  const e = renderExperienceHtml();
  assert.equal(e.match(/<li>/g).length, experience.length);
  for (const x of experience) assert.ok(e.includes(x.role));

  const s = renderSkillsHtml();
  assert.equal(s.match(/<span class="skill">/g).length, skills.length);
  for (const x of skills) assert.ok(s.includes(x));

  const hostile = renderSkillsHtml(['"><script>alert(1)']);
  assert.ok(!hostile.includes("<script>"));
});

test("greetingFor uses the first word with a fallback", () => {
  assert.equal(greetingFor("Ada Lovelace"), "Ada");
  assert.equal(greetingFor("  Grace   Hopper "), "Grace");
  assert.equal(greetingFor(""), "there");
  assert.equal(greetingFor(null), "there");
});

test("index.html: no duplicate element ids", () => {
  const ids = [...indexHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const dupes = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  assert.deepEqual(dupes, [], `duplicate ids: ${dupes.join(", ")}`);
});

test("index.html: every in-page anchor resolves to an existing id", () => {
  const ids = new Set([...indexHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const hrefs = [...indexHtml.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length > 0, "expected some in-page anchors");
  for (const h of hrefs) assert.ok(ids.has(h), `dangling anchor #${h}`);
});

test("index.html: skills renderer targets a real, non-section container", () => {
  assert.ok(indexHtml.includes('id="skills-list"'), "skills-list container missing");
  assert.ok(
    !/<section[^>]*id="skills-list"/.test(indexHtml),
    "skills-list must not be the section element",
  );
});

test("index.html: contact form status is an aria live region", () => {
  assert.match(indexHtml, /id="form-status"[^>]*role="status"/);
});

const PAGES_BASE = "https://billyx86.github.io/workspace-portfolio-app/";

function metaContent(attr, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `<meta[^>]*\\b${attr}="${escaped}"[^>]*\\bcontent="([^"]*)"`,
    "i",
  );
  return indexHtml.match(re)?.[1] ?? "";
}

test("index.html: declares Open Graph and Twitter card metadata", () => {
  for (const prop of ["og:title", "og:description", "og:type", "og:url", "og:image"]) {
    const val = metaContent("property", prop).trim();
    assert.ok(val.length > 0, `missing or empty ${prop}`);
  }
  assert.equal(metaContent("name", "twitter:card"), "summary_large_image");
  assert.ok(
    metaContent("property", "og:url").startsWith(PAGES_BASE),
    `og:url must start with ${PAGES_BASE}`,
  );
  assert.ok(
    metaContent("property", "og:image").startsWith(PAGES_BASE),
    `og:image must start with ${PAGES_BASE}`,
  );
});

test("index.html: declares a favicon link with non-empty href", () => {
  const match = indexHtml.match(/<link[^>]*\brel="icon"[^>]*\bhref="([^"]+)"/i);
  assert.ok(match && match[1].trim().length > 0, 'missing link rel="icon" with non-empty href');
});

test("index.html: og:image resolves to a file in the repo root", () => {
  const ogImage = metaContent("property", "og:image");
  assert.ok(ogImage.startsWith(PAGES_BASE), `og:image must start with ${PAGES_BASE}`);
  const relPath = ogImage.slice(PAGES_BASE.length);
  assert.ok(relPath.length > 0, "og:image path after base must be non-empty");
  const filePath = join(here, "..", relPath);
  assert.ok(statSync(filePath).isFile(), `expected ${relPath} to exist in repo root`);
});

// Issue #3 — contact form validation, mailto builder, and real submission target.
test("validateContactForm accepts valid input and trims surrounding whitespace", () => {
  assert.deepEqual(
    validateContactForm({
      name: "  Ada Lovelace  ",
      email: "  ada@example.com ",
      message: "  Let's build something calm.  ",
    }),
    { valid: true, errors: {} },
  );
  assert.deepEqual(
    validateContactForm({
      name: "a".repeat(100),
      email: "a@b.co",
      message: "m".repeat(5000),
    }),
    { valid: true, errors: {} },
  );
});

test("validateContactForm rejects empty, malformed, whitespace-only, and over-long fields", () => {
  const emptyName = validateContactForm({
    name: "",
    email: "ada@example.com",
    message: "Hello",
  });
  assert.equal(emptyName.valid, false);
  assert.ok(emptyName.errors.name);
  assert.equal(emptyName.errors.email, undefined);
  assert.equal(emptyName.errors.message, undefined);

  const blankName = validateContactForm({
    name: "   ",
    email: "ada@example.com",
    message: "Hello",
  });
  assert.equal(blankName.valid, false);
  assert.ok(blankName.errors.name);

  for (const bad of ["", "not-an-email", "ada@localhost", "ada lovelace@example.com"]) {
    const res = validateContactForm({
      name: "Ada",
      email: bad,
      message: "Hello",
    });
    assert.equal(res.valid, false, `expected ${JSON.stringify(bad)} to be rejected`);
    assert.ok(res.errors.email);
  }

  const emptyMessage = validateContactForm({
    name: "Ada",
    email: "ada@example.com",
    message: "   \n\t ",
  });
  assert.equal(emptyMessage.valid, false);
  assert.ok(emptyMessage.errors.message);

  const overLong = validateContactForm({
    name: "n".repeat(101),
    email: `${"e".repeat(250)}@example.com`,
    message: "m".repeat(5001),
  });
  assert.equal(overLong.valid, false);
  assert.ok(overLong.errors.name);
  assert.ok(overLong.errors.email);
  assert.ok(overLong.errors.message);
});

test("buildMailtoLink encodes subject/body and returns null when recipient is empty", () => {
  assert.equal(typeof CONTACT_RECIPIENT, "string");
  assert.ok(CONTACT_RECIPIENT.length > 0);

  const payload = {
    name: "Ada & Grace = ?#1",
    email: "ada@example.com",
    message: "Line 1 & more?\nLine 2 = #hash",
  };

  assert.equal(buildMailtoLink(payload, ""), null);
  assert.equal(buildMailtoLink(payload, "   "), null);
  assert.equal(buildMailtoLink(payload, null), null);
  assert.equal(buildMailtoLink(payload), null);

  const href = buildMailtoLink(payload, CONTACT_RECIPIENT);
  assert.ok(href && href.startsWith(`mailto:${CONTACT_RECIPIENT}?`));
  assert.ok(!/[\r\n]/.test(href), "href must not contain raw newlines");

  const queryParts = href.split("?");
  assert.equal(queryParts.length, 2, "href must have exactly one '?' delimiter");

  const params = queryParts[1].split("&");
  assert.equal(params.length, 2, "query must have exactly subject and body params");

  const [subjectPart, bodyPart] = params;
  assert.ok(subjectPart.startsWith("subject="));
  assert.ok(bodyPart.startsWith("body="));

  const encodedSubject = subjectPart.slice("subject=".length);
  const encodedBody = bodyPart.slice("body=".length);
  for (const encoded of [encodedSubject, encodedBody]) {
    assert.ok(!/[&=?#]/.test(encoded), `raw delimiter leaked in ${encoded}`);
  }

  const decodedSubject = decodeURIComponent(encodedSubject);
  const decodedBody = decodeURIComponent(encodedBody);
  assert.equal(decodedSubject, `Portfolio contact — ${payload.name}`);
  assert.ok(decodedSubject.includes(payload.name));
  assert.ok(decodedBody.includes(`From: ${payload.email}`));
  assert.ok(decodedBody.includes(payload.message));
});

test("contact form uses a real submission target without fake success claims", () => {
  assert.doesNotMatch(appJs, /message received/i, "demo success text must be removed from app.js");
  assert.doesNotMatch(indexHtml, /message received/i, "demo success text must not appear in index.html");

  const formTag = indexHtml.match(/<form[^>]*\bid="contact-form"[^>]*>/i)?.[0] ?? "";
  assert.ok(formTag.length > 0, "contact-form element missing");
  assert.doesNotMatch(formTag, /\baction\s*=/i, "contact form must not point action= at a fabricated endpoint");

  assert.match(indexHtml, /<input[^>]*\bname="email"[^>]*\btype="email"[^>]*\brequired\b/i);
  assert.match(indexHtml, /<textarea[^>]*\bname="message"[^>]*\brequired\b[^>]*\bmaxlength="5000"/i);

  assert.match(appJs, /\bsetupForm\(\);/, "browser bootstrap must wire setupForm()");
  assert.match(appJs, /window\.location\.href\s*=\s*link/, "setupForm must open the mailto link");
});
