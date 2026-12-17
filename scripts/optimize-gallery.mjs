#!/usr/bin/env node
/**
 * Готовит фото для скрытой галереи (src/pages/foto-*.astro).
 *
 * Берёт исходники (JPG/PNG/HEIC, по 5–20 МБ), поворачивает по EXIF,
 * ужимает до 2000 px по длинной стороне и сохраняет в WebP. Метаданные
 * (в т.ч. GPS) вырезаются. Дальше Astro сам нарезает из них превью.
 *
 *   node scripts/optimize-gallery.mjs "<папка архива>" "<папка активистов>"
 *
 * Имена архива: «N_MM.YYYY.ext» или «N_без даты.ext» → «NNN_YYYY-MM.webp» / «NNN_nodate.webp».
 * Сабантуй и другие события-альбомы — отдельным скриптом optimize-album.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import { IMG, run } from "./lib/gallery-image.mjs";

const [archiveDir, activistsDir] = process.argv.slice(2);
if (!archiveDir || !activistsDir) {
	console.error('Usage: node scripts/optimize-gallery.mjs "<архив>" "<активисты>"');
	process.exit(1);
}

const OUT = path.resolve("src/assets/gallery");

/* ---------- архив ---------- */
const archiveOut = path.join(OUT, "archive");
fs.mkdirSync(archiveOut, { recursive: true });
const archiveJobs = [];
for (const name of fs.readdirSync(archiveDir)) {
	const src = path.join(archiveDir, name);
	if (/\.mp4$/i.test(name)) {
		const m = name.match(/^(\d+)_(\d{2})\.(\d{4})/);
		const out = m ? `${m[1].padStart(3, "0")}_${m[3]}-${m[2]}.mp4` : name;
		fs.copyFileSync(src, path.join(archiveOut, out));
		continue;
	}
	if (!IMG.test(name)) continue;
	const dated = name.match(/^(\d+)_(\d{2})\.(\d{4})\./);
	const undated = name.match(/^(\d+)_без даты\./);
	let out;
	if (dated) out = `${dated[1].padStart(3, "0")}_${dated[3]}-${dated[2]}.webp`;
	else if (undated) out = `${undated[1].padStart(3, "0")}_nodate.webp`;
	else {
		console.warn(`  пропущен (непонятное имя): ${name}`);
		continue;
	}
	archiveJobs.push([src, path.join(archiveOut, out)]);
}

/* ---------- активисты ---------- */
const LATIN = { rinata: "Рината", ruslan: "Руслан", saida: "Саида" };
const SLUG = Object.fromEntries(
	"а-a б-b в-v г-g д-d е-e ё-e ж-zh з-z и-i й-y к-k л-l м-m н-n о-o п-p р-r с-s т-t у-u ф-f х-h ц-ts ч-ch ш-sh щ-sch ъ- ы-y ь- э-e ю-yu я-ya"
		.split(" ")
		.map((p) => p.split("-")),
);
const toSlug = (s) =>
	s
		.toLowerCase()
		.split("")
		.map((c) => SLUG[c] ?? c)
		.join("")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

const activistsOut = path.join(OUT, "activists");
fs.mkdirSync(activistsOut, { recursive: true });
const labels = {};
const activistJobs = [];
for (const name of fs.readdirSync(activistsDir).sort((a, b) => a.localeCompare(b, "ru"))) {
	if (!IMG.test(name)) continue;
	const base = name.replace(IMG, "").normalize("NFC");
	const label =
		LATIN[base.toLowerCase()] ??
		base
			.replace(/мал\.? размер/i, "")
			.replace(/[\s_]*\d+\s*$/, "")
			.replace(/_/g, " ")
			.trim();
	const file = `${toSlug(base)}.webp`;
	// «АБУ» → «Абу»
	labels[file] = label === label.toUpperCase() ? label[0] + label.slice(1).toLowerCase() : label;
	activistJobs.push([path.join(activistsDir, name), path.join(activistsOut, file)]);
}
fs.writeFileSync(path.join(activistsOut, "labels.json"), `${JSON.stringify(labels, null, "\t")}\n`);

console.log(`Архив: ${archiveJobs.length} фото`);
await run(archiveJobs);
console.log(`Активисты: ${activistJobs.length} фото`);
await run(activistJobs);
console.log("Готово →", path.relative(process.cwd(), OUT));
