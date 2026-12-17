type Entry = { value: string; metadata?: unknown; expiresAt: number };
type PutOptions = { metadata?: unknown; expiration?: number; expirationTtl?: number };

const nowInSeconds = () => Date.now() / 1000;

/** The slice of Workers KV that @cloudflare/workers-oauth-provider uses, kept in memory. */
export function memoryKv() {
  const entries = new Map<string, Entry>();
  return {
    entries,
    async get(key: string, options?: { type?: string } | string) {
      const entry = entries.get(key);
      if (!entry || entry.expiresAt <= nowInSeconds()) return null;
      const type = typeof options === "string" ? options : options?.type;
      return type === "json" ? JSON.parse(entry.value) : entry.value;
    },
    async put(key: string, value: string, options: PutOptions = {}) {
      const expiresAt = options.expiration ?? (options.expirationTtl ? nowInSeconds() + options.expirationTtl : Infinity);
      entries.set(key, { value, metadata: options.metadata, expiresAt });
    },
    async delete(key: string) {
      entries.delete(key);
    },
    async list({ prefix = "", limit = 1000, cursor }: { prefix?: string; limit?: number; cursor?: string } = {}) {
      const names = [...entries.keys()].filter((name) => name.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = names.slice(start, start + limit);
      const done = start + limit >= names.length;
      return {
        keys: page.map((name) => ({ name, metadata: entries.get(name)?.metadata })),
        list_complete: done,
        cursor: done ? undefined : String(start + limit),
      };
    },
  };
}
