#!/usr/bin/env node
/**
 * Готовит альбом события (Сабантуй и т.п.) для скрытой галереи:
 * src/assets/gallery/albums/<slug>/NN/NNN.webp + album.json с названиями разделов.
 * Страница /foto-idel-q7x4k9m2/<slug>/ и вкладка в шапке появятся сами.
 *
 *   node scripts/optimize-album.mjs <slug> --title "Сабантуй 2026" --date 2026-06-14 \
 *     "Начало Сабантуя=/путь/к/папке" "Фото Фаниса=/папка1" "Фото Фаниса=/папка2" ...
 *
 * - Каждый аргумент «Название раздела=папка»; одинаковые названия сливаются в один раздел.
 * - Папки читаются без вложенных (подпапку передайте отдельным аргументом).
 * - Порядок разделов — как в аргументах, фото внутри — по имени файла.
 * - Одинаковые файлы (дубли между папками) пропускаются.
 * - Альбом пересобирается целиком: старая папка альбома удаляется.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { IMG, PRESETS, run } from "./lib/gallery-image.mjs";

const args = process.argv.slice(2);
const slug = args.shift();
const opt = (name) => {
	const i = args.indexOf(`--${name}`);
	if (i === -1) return undefined;
	const [, value] = args.splice(i, 2);
	return value;
};
const title = opt("title");
const date = opt("date");
const description = opt("description");

if (!slug || !/^[a-z0-9-]+$/.test(slug) || !title || !args.length) {
	console.error('Usage: node scripts/optimize-album.mjs <slug> --title "…" [--date YYYY-MM-DD] "Раздел=папка" …');
	process.exit(1);
}

const SLUG = Object.fromEntries(
	"а-a б-b в-v г-g д-d е-e ё-e ж-zh з-z и-i й-y к-k л-l м-m н-n о-o п-p р-r с-s т-t у-u ф-f х-h ц-ts ч-ch ш-sh щ-sch ъ- ы-y ь- э-e ю-yu я-ya"
		.split(" ")
		.map((p) => p.split("-")),
);
const toSlug = (s) =>
	s
		.normalize("NFC")
		.toLowerCase()
		.split("")
		.map((c) => SLUG[c] ?? c)
		.join("")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

/* ---------- разделы ---------- */
const sections = [];
for (const arg of args) {
	const i = arg.indexOf("=");
	if (i === -1) throw new Error(`Нужно «Раздел=папка»: ${arg}`);
	const name = arg.slice(0, i).trim();
	const dir = arg.slice(i + 1);
	if (!fs.statSync(dir).isDirectory()) throw new Error(`Не папка: ${dir}`);
	let section = sections.find((s) => s.title === name);
	if (!section) sections.push((section = { title: name, files: [] }));
	section.files.push(
		...fs
			.readdirSync(dir, { withFileTypes: true })
			.filter((d) => d.isFile() && IMG.test(d.name))
			.map((d) => path.join(dir, d.name))
			.sort((a, b) => path.basename(a).localeCompare(path.basename(b), "en", { numeric: true })),
	);
}

/* ---------- задания ---------- */
const OUT = path.resolve("src/assets/gallery/albums", slug);
fs.rmSync(OUT, { recursive: true, force: true });

const seen = new Set();
const fingerprint = (file) => {
	const fd = fs.openSync(file, "r");
	const buf = Buffer.alloc(256 * 1024);
	const n = fs.readSync(fd, buf, 0, buf.length, 0);
	fs.closeSync(fd);
	return `${fs.statSync(file).size}:${crypto.createHash("md5").update(buf.subarray(0, n)).digest("hex")}`;
};

const jobs = [];
const meta = { title, date, description, sections: [] };
sections.forEach((s, si) => {
	const dir = String(si + 1).padStart(2, "0");
	fs.mkdirSync(path.join(OUT, dir), { recursive: true });
	let n = 0;
	for (const file of s.files) {
		const fp = fingerprint(file);
		if (seen.has(fp)) {
			console.log(`  дубль, пропущен: ${file}`);
			continue;
		}
		seen.add(fp);
		jobs.push([file, path.join(OUT, dir, `${String(++n).padStart(3, "0")}.webp`)]);
	}
	meta.sections.push({ dir, id: toSlug(s.title), title: s.title, count: n });
	console.log(`${dir}  ${s.title}: ${n}`);
});

fs.writeFileSync(path.join(OUT, "album.json"), `${JSON.stringify(meta, null, "\t")}\n`);
console.log(`\nВсего: ${jobs.length} фото`);
await run(jobs, PRESETS.album);
console.log("Готово →", path.relative(process.cwd(), OUT));
