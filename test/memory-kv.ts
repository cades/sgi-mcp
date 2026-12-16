type Entry = { value: string; metadata?: unknown };

/** The slice of Workers KV that @cloudflare/workers-oauth-provider uses, kept in memory. */
export function memoryKv() {
  const entries = new Map<string, Entry>();
  return {
    entries,
    async get(key: string, options?: { type?: string } | string) {
      const entry = entries.get(key);
      if (!entry) return null;
      const type = typeof options === "string" ? options : options?.type;
      return type === "json" ? JSON.parse(entry.value) : entry.value;
    },
    async put(key: string, value: string, options?: { metadata?: unknown }) {
      entries.set(key, { value, metadata: options?.metadata });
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
