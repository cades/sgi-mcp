import { DatabaseSync } from "node:sqlite";
import { sqliteDb as wrap } from "../src/sqlite-db.ts";

export const sqliteDb = () => wrap(new DatabaseSync(":memory:"));
