// 이 PC에서 말로 찾기를 시험할 때 kids-ask 함수를 켠다. agent 폴더에서: node --env-file=.env supabase/local.mjs
import { createServer } from "node:http";

let handler;
globalThis.Deno = { env: { get: (name) => process.env[name] }, serve: (h) => (handler = h) };
await import("./functions/kids-ask/index.ts");
createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const out = await handler(new Request(`http://127.0.0.1:8790${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
  res.writeHead(out.status, Object.fromEntries(out.headers)).end(await out.text());
}).listen(8790, "127.0.0.1", () => console.log("말로 찾기: http://127.0.0.1:8790"));
