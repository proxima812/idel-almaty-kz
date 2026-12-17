import type { ImageMetadata } from "astro";
import { getImage } from "astro:assets";

/** Общая логика скрытых страниц фотоархива (src/pages/foto-idel-q7x4k9m2/). */

export const GALLERY_BASE = "/foto-idel-q7x4k9m2/";
export const DRIVE_URL =
	"https://drive.google.com/drive/folders/10FVsddrFOL-Z6x6U434o4xfX0WE3edTu?usp=drive_link";

export type GalleryItem = {
	kind: "image" | "video";
	thumb: string;
	thumbSrcset?: string;
	full: string;
	fullSrcset?: string;
	width: number;
	height: number;
	caption: string;
	alt: string;
};

/**
 * Превью для сетки (400 и 640 px — колонки не шире 280 px) и большая версия для просмотра: 1280 px
 * и сам подготовленный оригинал (до 2000 px, уже сжат скриптом — повторно
 * не пережимаем, иначе файл только толстеет).
 */
export async function prepareImage(img: ImageMetadata, caption: string, alt: string): Promise<GalleryItem> {
	const thumbWidths = [400, 640].filter((w) => w < img.width);
	if (!thumbWidths.length) thumbWidths.push(img.width);
	const midWidths = [1280].filter((w) => w < img.width);

	const [thumbs, mids] = await Promise.all([
		Promise.all(thumbWidths.map((w) => getImage({ src: img, width: w, format: "webp", quality: 72 }))),
		Promise.all(midWidths.map((w) => getImage({ src: img, width: w, format: "webp", quality: 78 }))),
	]);
	const full = [...mids.map((m, i) => ({ src: m.src, w: midWidths[i] })), { src: img.src, w: img.width }];

	return {
		kind: "image",
		thumb: thumbs[0].src,
		thumbSrcset: thumbs.map((t, i) => `${t.src} ${thumbWidths[i]}w`).join(", "),
		full: img.src,
		fullSrcset: full.map((f) => `${f.src} ${f.w}w`).join(", "),
		width: img.width,
		height: img.height,
		caption,
		alt,
	};
}

export const plural = (n: number, forms: [string, string, string]) => {
	const m10 = n % 10;
	const m100 = n % 100;
	if (m10 === 1 && m100 !== 11) return forms[0];
	if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
	return forms[2];
};

/* ---------- альбомы событий (src/assets/gallery/albums/<slug>/album.json) ---------- */

export type AlbumMeta = {
	slug: string;
	title: string;
	date?: string;
	description?: string;
	sections: { dir: string; id: string; title: string; count: number }[];
};

const albumFiles = import.meta.glob<Omit<AlbumMeta, "slug">>("/src/assets/gallery/albums/*/album.json", {
	eager: true,
	import: "default",
});

/** Все альбомы, свежие первыми. */
export const albums: AlbumMeta[] = Object.entries(albumFiles)
	.map(([path, meta]) => ({ ...meta, slug: path.split("/").at(-2)! }))
	.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
