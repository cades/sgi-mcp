import { daisakuikeda } from "./daisakuikeda.ts";
import type { IndexedSite } from "./indexed-site.ts";
import { sokaglobal } from "./sokaglobal.ts";

export const INDEXED_SITES: readonly IndexedSite[] = [sokaglobal, daisakuikeda];

export const indexedSite = (id: string) => INDEXED_SITES.find((site) => site.id === id) ?? null;
