/**
 * Инкрементальный деплой dist/ на FTP (PS.KZ, httpdocs).
 *
 * Заливаются только новые и изменённые файлы. Что уже лежит на сервере, помним
 * в .deploy-cache.json (путь → md5), файл в .gitignore. Если кэша нет (первый
 * запуск, другой компьютер), смотрим содержимое /_astro на сервере: файлы там
 * с хэшем в имени, так что совпало имя и размер — значит, тот же файл.
 *
 * Порядок: сначала ассеты, потом HTML — чтобы страница не сослалась на картинку,
 * которой ещё нет. Старые файлы на сервере не удаляются (как и раньше).
 *
 *   bun run deploy            — как обычно
 *   bun run deploy -- --full  — залить всё заново, игнорируя кэш
 */
import { Client } from "basic-ftp";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const CACHE = path.join(ROOT, ".deploy-cache.json");
const FULL = process.argv.includes("--full");

const env = Object.fromEntries(
	fs.readFileSync(path.join(ROOT, ".env"), "utf8")
		.split("\n")
		.filter((l) => l.trim() && !l.trim().startsWith("#"))
		.map((l) => {
			const i = l.indexOf("=");
			return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
		}),
);
const REMOTE = "/" + (env.FTP_REMOTE_DIR ?? "").replace(/^\/+|\/+$/g, "");

/* ---------- что есть локально ---------- */
const walk = (dir) =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
		const full = path.join(dir, d.name);
		return d.isDirectory() ? walk(full) : [full];
	});

const local = walk(DIST)
	.filter((f) => !f.endsWith(".DS_Store") && !f.endsWith(".indexnow-cache.json"))
	.map((full) => {
		const rel = path.relative(DIST, full).split(path.sep).join("/");
		const buf = fs.readFileSync(full);
		return { rel, full, size: buf.length, hash: crypto.createHash("md5").update(buf).digest("hex") };
	});

let cache = {};
if (!FULL && fs.existsSync(CACHE)) cache = JSON.parse(fs.readFileSync(CACHE, "utf8"));
const saveCache = () => fs.writeFileSync(CACHE, JSON.stringify(cache, null, "\t"));

/* ---------- FTP ---------- */
const client = new Client(60_000);
client.ftp.verbose = false;
const connect = async () => {
	client.close();
	await client.access({
		host: env.FTP_HOST,
		port: Number(env.FTP_PORT ?? 21),
		user: env.FTP_USER,
		password: env.FTP_PASSWORD,
		secure: false,
	});
};

const fmt = (bytes) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} МБ` : `${Math.round(bytes / 1e3)} КБ`);

try {
	await connect();

	// Кэша нет — узнаём, какие хэшированные ассеты уже лежат на сервере
	if (!FULL && !Object.keys(cache).length) {
		try {
			const remote = await client.list(`${REMOTE}/_astro`);
			const sizes = new Map(remote.filter((f) => f.isFile).map((f) => [f.name, f.size]));
			for (const f of local) {
				if (f.rel.startsWith("_astro/") && sizes.get(f.rel.slice(7)) === f.size) cache[f.rel] = f.hash;
			}
			console.log(`Кэша нет: на сервере уже есть ${Object.keys(cache).length} файлов из _astro`);
		} catch {
			console.log("Кэша нет, папки _astro на сервере тоже — зальём всё");
		}
	}

	const isHtml = (f) => /\.(html|xml|txt)$/.test(f.rel) || f.rel === ".htaccess";
	const todo = local
		.filter((f) => cache[f.rel] !== f.hash)
		.sort((a, b) => Number(isHtml(a)) - Number(isHtml(b)) || a.rel.localeCompare(b.rel));

	const total = todo.reduce((s, f) => s + f.size, 0);
	console.log(`Файлов: ${local.length}, к заливке: ${todo.length} (${fmt(total)})\n`);

	let done = 0;
	let currentDir = "";
	for (const f of todo) {
		const dir = path.posix.join(REMOTE, path.posix.dirname(f.rel));
		for (let attempt = 1; ; attempt++) {
			try {
				if (dir !== currentDir) {
					await client.ensureDir(dir);
					currentDir = dir;
				}
				await client.uploadFrom(f.full, path.posix.basename(f.rel));
				break;
			} catch (err) {
				if (attempt >= 3) throw err;
				console.log(`  ! ${f.rel}: ${err.message} — переподключаюсь (${attempt}/3)`);
				await connect();
				currentDir = "";
			}
		}
		cache[f.rel] = f.hash;
		done++;
		console.log(`↑ [${done}/${todo.length}] ${f.rel} (${fmt(f.size)})`);
		if (done % 25 === 0) saveCache();
	}

	console.log(`\n✓ Deploy complete → ${env.FTP_HOST}${REMOTE} (${todo.length} файлов, ${fmt(total)})`);
} finally {
	saveCache();
	client.close();
}
