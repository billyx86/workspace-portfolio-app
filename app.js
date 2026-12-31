// Billy King portfolio — data-driven rendering + contact form.
//
// The render/validation helpers below are pure and exported for unit tests
// (see test/app.test.js). The DOM bootstrap at the bottom of the file only
// runs when the script is loaded in a browser; importing the module in Node
// (as the tests do) is a no-op.

import { projects, experience, skills } from "./data.js";

/**
 * Escape a value for safe interpolation into innerHTML.
 * Neutralises <, >, & and both quote characters so data can never open a new
 * tag or break out of an attribute.
 */
export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// The glow / x / y values are interpolated into an inline style attribute.
// HTML-escaping is not enough there: a ";" would begin a new declaration and
// a quote would break out of the attribute. Only allow a conservative
// character set and fall back to a safe default otherwise.
const CSS_VALUE_RE = /^[a-zA-Z0-9#%(),.\s-]+$/;

export function safeCssValue(value, fallback = "transparent") {
  const v = String(value).trim();
  return CSS_VALUE_RE.test(v) ? v : fallback;
}

export function renderProjectsHtml(items = projects) {
  return items
    .map(
      (p) => `
      <article class="project" style="--glow:${safeCssValue(p.glow)};--x:${safeCssValue(p.x, "80%")};--y:${safeCssValue(p.y, "20%")}">
        <span class="project-tag">${escapeHtml(p.tag)}</span>
        <h3>${escapeHtml(p.title)}</h3>
        <p>${escapeHtml(p.blurb)}</p>
        <div class="meta">${p.stack
          .map((s) => `<span class="chip">${escapeHtml(s)}</span>`)
          .join("")}</div>
      </article>`,
    )
    .join("");
}

export function renderExperienceHtml(entries = experience) {
  return entries
    .map(
      (e) => `
      <li>
        <span class="role">${escapeHtml(e.role)}</span>
        <span class="org">${escapeHtml(e.org)}</span>
        <span class="years">${escapeHtml(e.years)}</span>
      </li>`,
    )
    .join("");
}

export function renderSkillsHtml(list = skills) {
  return list
    .map((s) => `<span class="skill">${escapeHtml(s)}</span>`)
    .join("");
}

/** First word of a person's name, with a neutral fallback. */
export function greetingFor(name) {
  return String(name ?? "").trim().split(/\s+/)[0] || "there";
}

/**
 * Recipient address for the `mailto:` contact fallback (issue #3).
 * Placeholder/unconfigured — matches the footer placeholder until Billy
 * supplies a real address. Set this to the real address before shipping.
 */
export const CONTACT_RECIPIENT = "hello@example.com";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_MESSAGE_LENGTH = 5000;

/**
 * Validate contact form inputs (issue #3).
 * Trims all values before checking and returns `{ valid, errors }` with short
 * user-facing error strings keyed by field name.
 */
export function validateContactForm({ name, email, message } = {}) {
  const cleanName = String(name ?? "").trim();
  const cleanEmail = String(email ?? "").trim();
  const cleanMessage = String(message ?? "").trim();
  const errors = {};

  if (!cleanName) {
    errors.name = "Please enter your name.";
  } else if (cleanName.length > MAX_NAME_LENGTH) {
    errors.name = `Name must be ${MAX_NAME_LENGTH} characters or fewer.`;
  }

  if (!cleanEmail) {
    errors.email = "Please enter your email address.";
  } else if (cleanEmail.length > MAX_EMAIL_LENGTH) {
    errors.email = `Email must be ${MAX_EMAIL_LENGTH} characters or fewer.`;
  } else if (!EMAIL_RE.test(cleanEmail)) {
    errors.email = "Please enter a valid email address.";
  }

  if (!cleanMessage) {
    errors.message = "Please enter a message.";
  } else if (cleanMessage.length > MAX_MESSAGE_LENGTH) {
    errors.message = `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`;
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Build a prefilled `mailto:` href for the contact form (issue #3).
 * Escapes subject and body via `encodeURIComponent`.
 * Returns `null` when `recipient` is missing or empty so a broken `mailto:`
 * with an empty address is never emitted.
 */
export function buildMailtoLink({ name, email, message } = {}, recipient) {
  const to = String(recipient ?? "").trim();
  if (!to) return null;

  const cleanName = String(name ?? "").trim();
  const cleanEmail = String(email ?? "").trim();
  const cleanMessage = String(message ?? "").trim();

  const subject = `Portfolio contact — ${cleanName}`;
  const body = `From: ${cleanEmail}\n---\n${cleanMessage}`;

  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function mountSection(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

export const CONTACT_FIELDS = ["name", "email", "message"];

/**
 * Return the first invalid contact-form field in authoring order
 * (`name` → `email` → `message`), or `null` when none of those fields has an
 * error (issue #8).
 */
export function firstInvalidField(errors) {
  if (!errors || typeof errors !== "object") return null;
  for (const fieldName of CONTACT_FIELDS) {
    if (errors[fieldName]) return fieldName;
  }
  return null;
}

function clearFieldErrors(form) {
  for (const fieldName of CONTACT_FIELDS) {
    const field = form.elements?.namedItem?.(fieldName);
    if (field && typeof field.removeAttribute === "function") {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
    }
  }
}

function readContactFields(form) {
  if (
    typeof FormData === "function" &&
    typeof HTMLFormElement !== "undefined" &&
    form instanceof HTMLFormElement
  ) {
    const data = new FormData(form);
    return {
      name: data.get("name"),
      email: data.get("email"),
      message: data.get("message"),
    };
  }
  return {
    name: form.elements?.namedItem?.("name")?.value ?? "",
    email: form.elements?.namedItem?.("email")?.value ?? "",
    message: form.elements?.namedItem?.("message")?.value ?? "",
  };
}

/**
 * Wire the contact form to client-side validation, invalid-field focus
 * management (issue #8), and a `mailto:` fallback (issue #3). On valid
 * submission we do not claim delivery — we announce
 * "Your mail client is opening…" in the live region and open the mail client.
 *
 * Accepts optional `{ form, status }` overrides so unit tests can exercise
 * the submit handler without a DOM.
 */
export function setupForm({ form, status } = {}) {
  const formEl =
    form ??
    (typeof document !== "undefined"
      ? document.getElementById("contact-form")
      : null);
  const statusEl =
    status ??
    (typeof document !== "undefined"
      ? document.getElementById("form-status")
      : null);
  if (!formEl || !statusEl) return;
  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    clearFieldErrors(formEl);

    const fields = readContactFields(formEl);

    const { valid, errors } = validateContactForm(fields);
    if (!valid) {
      for (const fieldName of Object.keys(errors)) {
        const field = formEl.elements?.namedItem?.(fieldName);
        if (field && typeof field.setAttribute === "function") {
          field.setAttribute("aria-invalid", "true");
          field.setAttribute("aria-describedby", statusEl.id);
        }
      }
      statusEl.hidden = false;
      statusEl.textContent = `Please check the highlighted fields. ${Object.values(
        errors,
      ).join(" ")}`;
      const firstInvalid = firstInvalidField(errors);
      if (firstInvalid) {
        const firstField = formEl.elements?.namedItem?.(firstInvalid);
        if (firstField && typeof firstField.focus === "function") {
          firstField.focus();
        }
      }
      return;
    }

    const link = buildMailtoLink(fields, CONTACT_RECIPIENT);
    if (!link) {
      statusEl.hidden = false;
      statusEl.textContent = "Contact form is not configured yet.";
      return;
    }

    statusEl.hidden = false;
    statusEl.textContent = "Your mail client is opening…";
    window.location.href = link;
  });
}

// Browser bootstrap (no-op in Node, which is what the tests import).
if (typeof document !== "undefined") {
  const year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());
  mountSection("projects", renderProjectsHtml());
  mountSection("experience", renderExperienceHtml());
  // Target the inner chip container, NOT the skills <section> — the two used
  // to share id="skills", so getElementById hit the section and wiped its
  // heading + description. See the skills-list rename in index.html.
  mountSection("skills-list", renderSkillsHtml());
  setupForm();
}
