import { getDb } from "../server/db";
import { listEvents } from "../server/events";

const limit = Number(process.argv[2] ?? 100);
const rows = await listEvents(getDb().db, limit);
console.log(JSON.stringify({ count: rows.length, events: rows }, null, 2));
