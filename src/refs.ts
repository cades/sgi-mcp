import { assertAllowedUrl, SourceError } from "./http.ts";

export type Ref =
  | { kind: "gosho"; volume: string; page: number }
  | { kind: "sutra"; page: number }
  | { kind: "twsgi-news"; id: string }
  | { kind: "twsgi-buddha"; id: string };

const VOLUME = /^([1-9]|別冊)$/;
const MAX_GOSHO_PAGE = 3000;
export const SUTRA_PAGES = { first: 1, last: 784 };

export const REF_FORMATS = "gosho/{冊}/{頁}（冊是 1–6 或 別冊）、sutra/{頁}、twsgi/news/{編號}、twsgi/buddha/{編號}";

export function formatRef(ref: Ref): string {
  switch (ref.kind) {
    case "gosho":
      return `gosho/${ref.volume}/${ref.page}`;
    case "sutra":
      return `sutra/${ref.page}`;
    case "twsgi-news":
      return `twsgi/news/${ref.id}`;
    case "twsgi-buddha":
      return `twsgi/buddha/${ref.id}`;
  }
}

const positiveInt = (text: string | undefined, max: number) => {
  const value = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= max ? value : null;
};

function parseRefPath(path: string): Ref | null {
  const parts = path.split("/");
  if (parts[0] === "gosho" && parts.length === 3 && VOLUME.test(parts[1])) {
    const page = positiveInt(parts[2], MAX_GOSHO_PAGE);
    return page ? { kind: "gosho", volume: parts[1], page } : null;
  }
  if (parts[0] === "sutra" && parts.length === 2) {
    const page = positiveInt(parts[1], SUTRA_PAGES.last);
    return page ? { kind: "sutra", page } : null;
  }
  if (parts[0] === "twsgi" && parts.length === 3 && /^\d{1,9}$/.test(parts[2])) {
    if (parts[1] === "news") return { kind: "twsgi-news", id: parts[2] };
    if (parts[1] === "buddha") return { kind: "twsgi-buddha", id: parts[2] };
  }
  return null;
}

function parseSourceUrl(url: URL): Ref | null {
  const letter = url.pathname.match(/^\/letter_detail\/(\d+)$/);
  if (letter) return parseRefPath(`gosho/${url.searchParams.get("volumes") ?? ""}/${letter[1]}`);
  const sutra = url.pathname.match(/^\/sutra_detail\/(\d+)$/);
  if (sutra) return parseRefPath(`sutra/${sutra[1]}`);
  if (url.pathname === "/index-news-detail.php") return parseRefPath(`twsgi/news/${url.searchParams.get("n_id") ?? ""}`);
  if (url.pathname === "/buddha-detail.php") return parseRefPath(`twsgi/buddha/${url.searchParams.get("b_id") ?? ""}`);
  return null;
}

/** Accepts a ref from search results or a page URL on an allowed site. */
export function parseRef(input: string): Ref {
  const text = input.trim();
  const ref = /^https?:\/\//.test(text) ? parseSourceUrl(assertAllowedUrl(text)) : parseRefPath(text);
  if (!ref) throw new SourceError(`看不懂「${text}」。可以用 search 給的 ref（${REF_FORMATS}），或這些網站的內文頁網址。`);
  return ref;
}
