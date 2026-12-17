import { z } from "zod";
import { SEARCH_SOURCES } from "./tools.ts";

/** What each tool accepts, shared by the MCP server and the command-line tool. */
export const SEARCH_INPUT = z.object({
  query: z.string().trim().min(2).max(50).describe("關鍵字，至少 2 個字；多個關鍵字用空格隔開"),
  sources: z
    .array(z.enum(SEARCH_SOURCES))
    .min(1)
    .optional()
    .describe(
      "要查哪些來源，預設全部。gosho＝御書，lotus_sutra＝法華經並開結，twsgi＝台灣創價學會，sokaglobal＝創價學會全球網，daisakuikeda＝池田大作官方網站",
    ),
  page: z.number().int().min(1).max(50).default(1).describe("第幾頁，預設 1"),
});

export const READ_INPUT = z.object({
  ref: z.string().trim().min(1).max(300).describe("search 給的 ref，或內文頁網址"),
  part: z.number().int().min(1).max(50).default(1).describe("長文章的第幾段，預設 1"),
});

export const DEFINE_INPUT = z.object({
  term: z.string().trim().min(1).max(30).describe("要查的詞，例如「一念三千」"),
  page: z.number().int().min(1).max(20).default(1).describe("第幾頁，預設 1"),
});
