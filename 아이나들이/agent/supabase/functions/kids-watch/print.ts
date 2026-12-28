// 이 PC에서 시험할 때 쓴다: node print.ts kiumtteul
import { read } from "./read.ts";
const started = Date.now(), rows = await read(process.argv[2]);
console.log(JSON.stringify({ seconds: (Date.now() - started) / 1000, rows }));
