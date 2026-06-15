const FETCH_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 512_000;
const MAX_TEXT_CHARS = 3_000;

export interface PageExtract {
  page_title: string | null;
  meta_description: string | null;
  visible_text: string;
  fetch_error: string | null;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function extractTagContent(html: string, tag: string): string | null {
  const match = html.match(
    new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"),
  );
  if (!match?.[1]) return null;
  return decodeHtmlEntities(match[1].replace(/<[^>]+>/g, " ").trim());
}

function extractMetaContent(html: string, attr: string, value: string): string | null {
  const patterns = [
    new RegExp(
      `<meta[^>]+${attr}=["']${value}["'][^>]+content=["']([^"']*)["']`,
      "i",
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+${attr}=["']${value}["']`,
      "i",
    ),
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return decodeHtmlEntities(match[1].trim());
    }
  }

  return null;
}

export function extractVisibleText(html: string, maxLen = MAX_TEXT_CHARS): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  const text = decodeHtmlEntities(
    withoutScripts.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  );

  return text.slice(0, maxLen);
}

export function parseHtmlPage(html: string): Omit<PageExtract, "fetch_error"> {
  const page_title = extractTagContent(html, "title");
  const meta_description =
    extractMetaContent(html, "name", "description") ??
    extractMetaContent(html, "property", "og:description") ??
    extractMetaContent(html, "name", "twitter:description");

  const visible_text = extractVisibleText(html);

  return {
    page_title,
    meta_description,
    visible_text,
  };
}

function isValidFetchUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export async function fetchPageExtract(url: string): Promise<PageExtract> {
  if (!isValidFetchUrl(url)) {
    return {
      page_title: null,
      meta_description: null,
      visible_text: "",
      fetch_error: "Invalid source URL.",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent":
          "ResumeX-Sourcing-Copilot/1.0 (public page enrichment; +https://resumex.local)",
      },
      redirect: "follow",
    });

    if (!response.ok) {
      return {
        page_title: null,
        meta_description: null,
        visible_text: "",
        fetch_error: `Page fetch failed (${response.status}).`,
      };
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("text/plain")) {
      return {
        page_title: null,
        meta_description: null,
        visible_text: "",
        fetch_error: "Source URL did not return HTML content.",
      };
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return {
        page_title: null,
        meta_description: null,
        visible_text: "",
        fetch_error: "Could not read page response.",
      };
    }

    let html = "";
    let bytes = 0;
    const decoder = new TextDecoder();

    while (bytes < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      bytes += value.length;
      html += decoder.decode(value, { stream: true });
    }

    reader.cancel().catch(() => undefined);

    const parsed = parseHtmlPage(html);
    return {
      ...parsed,
      fetch_error: null,
    };
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "Page fetch timed out."
        : error instanceof Error
          ? error.message
          : "Page fetch failed.";

    return {
      page_title: null,
      meta_description: null,
      visible_text: "",
      fetch_error: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}
