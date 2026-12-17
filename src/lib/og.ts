// Imagen de vista previa al compartir (Open Graph) para cada ficha: el fotograma de TMDB de la
// película (src/assets/backdrops/<slug>.jpg, descargado con `pnpm tmdb`) recortado a 1200×630.
// Se genera al compilar; sin fotograma, la página usa la imagen genérica (public/og.jpg).
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';

const backdrops = import.meta.glob<{ default: ImageMetadata }>('../assets/backdrops/*.jpg', { eager: true });

/** URL de la imagen del primer slug de película que tenga fotograma, o undefined. */
export async function ogImageFor(slugs: string[]): Promise<string | undefined> {
	for (const slug of slugs) {
		const src = backdrops[`../assets/backdrops/${slug}.jpg`]?.default;
		if (!src) continue;
		// JPEG y no WebP: WhatsApp y otras apps no siempre muestran WebP en las vistas previas
		const image = await getImage({ src, width: 1200, height: 630, fit: 'cover', format: 'jpg', quality: 78 });
		return image.src;
	}
	return undefined;
}
