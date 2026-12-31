// aeograde structured-data module: parses every JSON-LD block (incl. @graph),
// inventories @types, and validates required properties per common schema.org type.
// Malformed JSON is reported as its own finding — separate from validation issues.

import type { PageData } from "./analyze";

export interface SchemaMalformed { page: string; error: string }
export interface SchemaIssue { page: string; type: string; message: string }

export interface SchemaReport {
  /** total JSON-LD blocks encountered */
  blocks: number;
  /** blocks that parsed as JSON */
  parsed: number;
  malformed: SchemaMalformed[];
  typeCounts: Record<string, number>;
  issues: SchemaIssue[];
  pagesWithJsonLd: number;
  orgPresent: boolean;
  sameAsCount: number;
  faq: { pages: number; questions: number; missingAnswer: number };
  has: {
    faq: boolean; qa: boolean; howto: boolean; article: boolean; breadcrumb: boolean;
    website: boolean; webpage: boolean; org: boolean; product: boolean; service: boolean; person: boolean;
  };
}

const ORG_TYPES = new Set(["organization", "localbusiness", "medicalclinic", "dentist", "medicalbusiness", "restaurant", "store", "cafeorcoffeeshop", "professionalservice", "onlinebusiness"]);
const ARTICLE_TYPES = new Set(["article", "blogposting", "newsarticle", "scholarlyarticle", "techarticle", "socialmediaposting"]);

function typesOf(node: Record<string, unknown>): string[] {
  const t = node["@type"];
  if (typeof t === "string") return [t];
  if (Array.isArray(t)) return t.filter((x): x is string => typeof x === "string");
  return [];
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function hasText(x: unknown): boolean {
  if (typeof x === "string") return x.trim().length > 0;
  if (isObj(x)) {
    if (typeof x.text === "string" && x.text.trim()) return true;
    if (typeof x["@value"] === "string" && x["@value"].trim()) return true;
  }
  return false;
}

function pathOf(pageUrl: string): string {
  try { const p = new URL(pageUrl).pathname || "/"; return p.length > 48 ? p.slice(0, 47) + "\u2026" : p; } catch { return pageUrl.slice(0, 48); }
}

function capStr(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "\u2026" : s;
}

/** required properties per @type (lowercase). */
const REQUIRED: Record<string, string[]> = {
  organization: ["name", "url", "sameAs"],
  localbusiness: ["name", "address", "telephone"],
  medicalclinic: ["name", "address", "telephone", "medicalSpecialty"],
  dentist: ["name", "address", "telephone"],
  medicalbusiness: ["name", "address", "telephone"],
  restaurant: ["name", "address", "telephone"],
  store: ["name", "address", "telephone"],
  website: ["name", "url"],
  webpage: ["name"],
  breadcrumblist: ["itemListElement"],
  howto: ["name", "step"],
  product: ["name", "image", "offers"],
  service: ["name", "provider"],
  person: ["name"],
};

export function analyzeSchema(pages: PageData[]): SchemaReport {
  const malformed: SchemaMalformed[] = [];
  const issues: SchemaIssue[] = [];
  const typeCounts: Record<string, number> = {};
  const nodes: { page: string; node: Record<string, unknown> }[] = [];
  let blocks = 0;
  let parsed = 0;
  let pagesWithJsonLd = 0;
  let sameAsCount = 0;

  const pushIssue = (page: string, type: string, message: string) => {
    if (issues.length < 30) issues.push({ page, type, message: capStr(message, 180) });
  };

  for (const p of pages) {
    let hadBlock = false;
    for (const raw of p.jsonLdBlocks) {
      blocks++;
      hadBlock = true;
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw);
        parsed++;
      } catch (e) {
        if (malformed.length < 10) malformed.push({ page: pathOf(p.url), error: capStr(e instanceof Error ? e.message : "not valid JSON", 80) });
        continue;
      }
      const collect = (x: unknown): void => {
        if (Array.isArray(x)) { x.forEach(collect); return; }
        if (!isObj(x)) return;
        if (typesOf(x).length > 0) nodes.push({ page: pathOf(p.url), node: x });
        const g = x["@graph"];
        if (g !== undefined) collect(g);
      };
      collect(parsedJson);
    }
    if (hadBlock) pagesWithJsonLd++;
  }

  const has: SchemaReport["has"] = {
    faq: false, qa: false, howto: false, article: false, breadcrumb: false,
    website: false, webpage: false, org: false, product: false, service: false, person: false,
  };
  const faq = { pages: 0, questions: 0, missingAnswer: 0 };

  for (const { page, node } of nodes) {
    const types = typesOf(node);
    for (const type of types) {
      const t = type.toLowerCase();
      typeCounts[type] = (typeCounts[type] ?? 0) + 1;

      if (t === "faqpage") {
        has.faq = true; faq.pages++;
        const me = node.mainEntity;
        const questions = Array.isArray(me) ? me : me !== undefined ? [me] : [];
        let missing = 0;
        let counted = 0;
        for (const q of questions) {
          if (!isObj(q)) { missing++; counted++; continue; }
          counted++;
          if (!hasText((q as Record<string, unknown>).name)) pushIssue(page, type, "FAQPage Question missing name");
          if (!isObj((q as Record<string, unknown>).acceptedAnswer) || !hasText((q as Record<string, unknown>).acceptedAnswer)) missing++;
        }
        faq.questions += counted;
        faq.missingAnswer += missing;
        if (counted === 0) pushIssue(page, type, "FAQPage present but mainEntity has no Questions");
        else if (missing > 0) pushIssue(page, type, `FAQPage present but ${missing} of ${counted} Questions have no acceptedAnswer`);
      }

      if (t === "qapage") {
        has.qa = true;
        const me = node.mainEntity;
        if (!isObj(me)) pushIssue(page, type, "QAPage missing mainEntity Question");
        else if (!isObj(me.acceptedAnswer) && !isObj(me.suggestedAnswer)) pushIssue(page, type, "QAPage Question has no acceptedAnswer or suggestedAnswer");
      }

      if (t === "howto") {
        has.howto = true;
        const steps = node.step;
        const stepCount = Array.isArray(steps) ? steps.length : steps !== undefined ? 1 : 0;
        if (stepCount === 0) pushIssue(page, type, "HowTo present but has no step");
      }

      if (t === "breadcrumblist") {
        has.breadcrumb = true;
        const items = node.itemListElement;
        const list = Array.isArray(items) ? items : items !== undefined ? [items] : [];
        if (list.length === 0) pushIssue(page, type, "BreadcrumbList present but itemListElement is empty");
        else {
          let n = 0;
          for (const el of list) {
            if (n >= 12) break;
            n++;
            if (typeof el === "string") continue;
            if (isObj(el)) {
              if (!hasText(el.name) && !isObj(el.item)) pushIssue(page, type, `BreadcrumbList item ${n} has neither name nor item`);
            } else pushIssue(page, type, `BreadcrumbList item ${n} is not a string or object`);
          }
        }
      }

      if (ARTICLE_TYPES.has(t)) has.article = true;
      if (t === "website") has.website = true;
      if (t === "webpage") has.webpage = true;
      if (t === "product") has.product = true;
      if (t === "service") has.service = true;
      if (t === "person") has.person = true;

      if (ORG_TYPES.has(t)) {
        has.org = true;
        const sa = node.sameAs;
        if (typeof sa === "string") sameAsCount += 1;
        else if (Array.isArray(sa)) sameAsCount += sa.length;
      }

      const required = REQUIRED[t] ?? (ARTICLE_TYPES.has(t) ? ["headline", "author", "datePublished"] : null);
      if (required) {
        for (const prop of required) {
          const v = node[prop];
          if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) {
            pushIssue(page, type, `${type} missing ${prop}`);
          }
        }
      }
    }
  }

  return {
    blocks, parsed, malformed, typeCounts, issues,
    pagesWithJsonLd, orgPresent: has.org, sameAsCount: Math.min(sameAsCount, 500), faq, has,
  };
}
