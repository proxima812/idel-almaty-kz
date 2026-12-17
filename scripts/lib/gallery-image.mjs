/**
 * Общая обработка фото для скрытой галереи: поворот по EXIF, ужатие по длинной
 * стороне (см. PRESETS), WebP, без метаданных (GPS тоже вырезается).
 * HEIC sharp не читает (нет HEVC в сборке) — сначала гоняем через sips (macOS).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

export const IMG = /\.(jpe?g|png|heic|webp)$/i;
/** Архив/активисты: 2000 px, q80. Альбомы событий (сотни кадров с зеркалки): 1800 px, q75. */
export const PRESETS = { archive: { max: 2000, quality: 80 }, album: { max: 1800, quality: 75 } };

let tmp;
export async function convert(src, dest, { max, quality } = PRESETS.archive) {
	let input = src;
	if (/\.heic$/i.test(src)) {
		tmp ??= fs.mkdtempSync(path.join(os.tmpdir(), "idel-gallery-"));
		input = path.join(tmp, `${path.basename(src)}.jpg`);
		execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "95", src, "--out", input], {
			stdio: "ignore",
		});
	}
	await sharp(input)
		.rotate()
		.resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
		.flatten({ background: "#ffffff" })
		.webp({ quality, effort: 5 })
		.toFile(dest);
}

/** Параллельная обработка списка [src, dest]. */
export async function run(jobs, preset = PRESETS.archive) {
	let done = 0;
	const queue = [...jobs];
	const workers = Array.from({ length: Math.max(2, os.cpus().length - 2) }, async () => {
		while (queue.length) {
			const [src, dest] = queue.shift();
			await convert(src, dest, preset);
			done++;
			if (done % 25 === 0 || done === jobs.length) console.log(`  ${done}/${jobs.length}`);
		}
	});
	await Promise.all(workers);
	if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
	tmp = undefined;
}
