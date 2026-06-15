import type { ExtractedCriteria } from "@/lib/candidates";

const OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-4o-mini";

export const SENIORITY_LEVELS = [
  "Intern",
  "Junior",
  "Mid-Level",
  "Senior",
  "Staff",
  "Principal",
  "Director",
  "VP",
  "C-Level",
] as const;

export type SeniorityLevel = (typeof SENIORITY_LEVELS)[number];

export interface ParsedJobDescription {
  title: string;
  seniority: string;
  locations: string[];
  required_skills: string[];
  preferred_skills: string[];
  industries: string[];
  target_companies: string[];
  years_experience: string;
  keywords: string[];
}

function cleanString(value: unknown, fallback = "Not stated"): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
}

function cleanArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => String(item).trim()).filter(Boolean))];
}

function normalizeSeniority(value: string): string {
  const trimmed = value.trim();
  const exact = SENIORITY_LEVELS.find(
    (level) => level.toLowerCase() === trimmed.toLowerCase(),
  );
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  if (lower.includes("intern")) return "Intern";
  if (lower.includes("junior") || lower.includes("entry")) return "Junior";
  if (lower.includes("mid")) return "Mid-Level";
  if (lower.includes("staff")) return "Staff";
  if (lower.includes("principal")) return "Principal";
  if (lower.includes("director")) return "Director";
  if (lower.includes("vp") || lower.includes("vice president")) return "VP";
  if (
    lower.includes("chief") ||
    lower.includes("c-level") ||
    lower.includes("ceo") ||
    lower.includes("cto") ||
    lower.includes("cfo")
  ) {
    return "C-Level";
  }
  if (lower.includes("senior") || lower.includes("sr.")) return "Senior";

  return trimmed || "Not stated";
}

export function normalizeParsedJobDescription(
  raw: Partial<ParsedJobDescription>,
): ParsedJobDescription {
  return {
    title: cleanString(raw.title, "Not stated"),
    seniority: normalizeSeniority(cleanString(raw.seniority, "Not stated")),
    locations: cleanArray(raw.locations),
    required_skills: cleanArray(raw.required_skills),
    preferred_skills: cleanArray(raw.preferred_skills),
    industries: cleanArray(raw.industries),
    target_companies: cleanArray(raw.target_companies),
    years_experience: cleanString(raw.years_experience, "Not stated"),
    keywords: cleanArray(raw.keywords),
  };
}

export function parsedToExtractedCriteria(
  parsed: ParsedJobDescription,
  parseSource: "ai" | "local",
): ExtractedCriteria {
  const combinedSkills = [
    ...parsed.required_skills,
    ...parsed.preferred_skills,
    ...parsed.keywords,
  ].filter((skill, index, arr) => arr.indexOf(skill) === index);

  return {
    jobTitle: parsed.title,
    seniority: parsed.seniority,
    location: parsed.locations[0] ?? "Not detected",
    locations: parsed.locations,
    skills: combinedSkills,
    required_skills: parsed.required_skills,
    preferred_skills: parsed.preferred_skills,
    industries: parsed.industries,
    target_companies: parsed.target_companies,
    years_experience: parsed.years_experience,
    keywords: parsed.keywords,
    parse_source: parseSource,
  };
}

function buildSystemPrompt(): string {
  return `You extract structured recruiting search criteria from job descriptions.

Rules:
- Extract ONLY information explicitly stated in the job description.
- Do NOT include descriptive sentences, marketing copy, or full requirement paragraphs.
- title must be a clean, searchable job title recruiters would use (e.g. "Mid-Level Software Engineer", NOT "Mid-Level Software Engineer to join our growing team").
- seniority must be exactly one of: Intern, Junior, Mid-Level, Senior, Staff, Principal, Director, VP, C-Level.
- Choose the seniority level explicitly stated or most clearly implied by the title. "Mid-Level Software Engineer" => Mid-Level, NOT Senior.
- If seniority is unclear, use the best match from the allowed list based on the title only.
- locations, required_skills, preferred_skills, industries, target_companies, and keywords must be concise items, not sentences.
- Use "Not stated" for years_experience if not explicitly mentioned.
- Return empty arrays when a category is not stated.
- Do not invent skills, companies, or locations.

Return valid JSON only:
{
  "title": "string",
  "seniority": "Intern|Junior|Mid-Level|Senior|Staff|Principal|Director|VP|C-Level",
  "locations": ["string"],
  "required_skills": ["string"],
  "preferred_skills": ["string"],
  "industries": ["string"],
  "target_companies": ["string"],
  "years_experience": "string",
  "keywords": ["string"]
}`;
}

export async function parseJobDescriptionWithAi(
  apiKey: string,
  jobDescription: string,
): Promise<ParsedJobDescription> {
  const response = await fetch(OPENAI_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildSystemPrompt() },
        {
          role: "user",
          content: JSON.stringify({ jobDescription }),
        },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenAI API error (${response.status}): ${text}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };

  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI returned an empty response.");
  }

  let parsed: Partial<ParsedJobDescription>;
  try {
    parsed = JSON.parse(content) as Partial<ParsedJobDescription>;
  } catch {
    throw new Error("OpenAI returned invalid JSON.");
  }

  return normalizeParsedJobDescription(parsed);
}

export function normalizeExtractedCriteria(
  criteria: ExtractedCriteria,
): ExtractedCriteria {
  return {
    ...criteria,
    locations:
      criteria.locations ??
      (criteria.location !== "Not detected" ? [criteria.location] : []),
    required_skills: criteria.required_skills ?? criteria.skills ?? [],
    preferred_skills: criteria.preferred_skills ?? [],
    target_companies: criteria.target_companies ?? [],
    years_experience: criteria.years_experience ?? "Not stated",
    keywords: criteria.keywords ?? [],
    parse_source: criteria.parse_source ?? "local",
  };
}
