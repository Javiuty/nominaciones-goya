// Datos estructurados (JSON-LD, vocabulario de schema.org) para que Google entienda qué hay en cada
// página: películas, personas, listas de nominadas y la ruta de navegación. No cambian nada visible;
// el Layout los pinta en <head> con la prop `schema`.
// Comprobar con https://search.google.com/test/rich-results una vez desplegado.
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';
import { countryName, edition, people, slugify, type Category, type Film, type Person } from './goya';

export type Schema = Record<string, unknown>;

/* ---------- Imágenes ---------- */

const posters = import.meta.glob<{ default: ImageMetadata }>('../assets/posters/*.{jpg,jpeg,png,webp,avif}', {
	eager: true,
});
const portraits = import.meta.glob<{ default: ImageMetadata }>('../assets/people/*.jpg', { eager: true });

const findAsset = (assets: Record<string, { default: ImageMetadata }>, slug: string) =>
	Object.entries(assets).find(([path]) => path.split('/').pop()?.replace(/\.[^.]+$/, '') === slug)?.[1].default;

/** Imagen en JPEG (la entienden todos los buscadores) con URL absoluta, o undefined si no existe. */
async function imageUrl(src: ImageMetadata | undefined, width: number, origin: URL) {
	if (!src) return undefined;
	const image = await getImage({ src, width, height: Math.round(width * 1.5), fit: 'cover', format: 'jpg', quality: 80 });
	return new URL(image.src, origin).href;
}

/* ---------- Utilidades ---------- */

const abs = (path: string, origin: URL) => new URL(path, origin).href;
const peopleBySlug = new Map(people.map((person) => [person.slug, person]));

/** Persona de schema.org; si tiene ficha en la web, enlazada a ella. */
function personRef(nombre: string, origin: URL): Schema {
	const person = peopleBySlug.get(slugify(nombre));
	return { '@type': 'Person', name: nombre, ...(person && { url: abs(`/personas/${person.slug}/`, origin) }) };
}

/** Premios ganados en esta edición, como texto ("Goya 2027 a Mejor película"). Vacío hasta la gala. */
const awards = (nominaciones: { categoria: string; ganador?: boolean }[]) =>
	nominaciones.filter((n) => n.ganador).map((n) => `${edition.nombre}: ${n.categoria}`);

/** Quita las claves vacías (undefined, null, '' o []) para no mandar ruido a Google. */
function clean(data: Schema): Schema {
	return Object.fromEntries(
		Object.entries(data).filter(
			([, value]) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length),
		),
	);
}

/* ---------- Esquemas ---------- */

/** Nombre del sitio: Google lo usa en los resultados en lugar del dominio. Solo en la portada. */
export function websiteSchema(origin: URL): Schema {
	return {
		'@type': 'WebSite',
		name: `Nominaciones ${edition.nombre}`,
		alternateName: ['Nominaciones Goya', edition.nombre],
		url: abs('/', origin),
		inLanguage: 'es-ES',
	};
}

/** Ruta de navegación: Inicio › Sección › Ficha. */
export function breadcrumbSchema(items: { name: string; path: string }[], origin: URL): Schema {
	return {
		'@type': 'BreadcrumbList',
		itemListElement: [{ name: 'Inicio', path: '/' }, ...items].map((item, index) => ({
			'@type': 'ListItem',
			position: index + 1,
			name: item.name,
			item: abs(item.path, origin),
		})),
	};
}

export async function movieSchema(film: Film, origin: URL): Promise<Schema> {
	const info = film.tmdb;
	const nominations = film.categorias.map((c) => (c.nominado ? `${c.categoria} (${c.nominado})` : c.categoria));
	return clean({
		'@type': 'Movie',
		name: film.pelicula,
		alternateName: info && info.titulo_original !== film.pelicula ? info.titulo_original : undefined,
		url: abs(`/peliculas/${film.slug}/`, origin),
		image: await imageUrl(findAsset(posters, film.slug), 600, origin),
		description:
			info?.sinopsis ??
			`${film.pelicula}, con ${film.nominaciones} ${film.nominaciones === 1 ? 'nominación' : 'nominaciones'} a los ${edition.nombre}: ${nominations.join(', ')}.`,
		datePublished: info?.fecha_estreno ?? undefined,
		duration: info?.duracion ? `PT${info.duracion}M` : undefined,
		genre: info?.generos,
		countryOfOrigin: info?.paises.map((code) => ({ '@type': 'Country', name: countryName(code) })),
		director: info?.direccion.map((nombre) => personRef(nombre, origin)),
		actor: info?.reparto.slice(0, 10).map(({ nombre }) => personRef(nombre, origin)),
		award: awards(film.categorias),
		sameAs: info?.url,
	});
}

export async function personSchema(person: Person, origin: URL): Promise<Schema> {
	const info = person.tmdb;
	return clean({
		'@type': 'Person',
		name: person.nombre,
		url: abs(`/personas/${person.slug}/`, origin),
		image: await imageUrl(findAsset(portraits, person.slug), 400, origin),
		description: info?.biografia ?? undefined,
		birthDate: info?.nacimiento ?? undefined,
		birthPlace: info?.lugar_nacimiento ? { '@type': 'Place', name: info.lugar_nacimiento } : undefined,
		award: awards(person.nominaciones),
		sameAs: info?.url,
	});
}

/** Lista de las películas finalistas de una categoría (formato de carrusel de Google: posición + URL). */
export function categorySchema(category: Category, origin: URL): Schema {
	// Una película puede tener dos candidaturas en la misma categoría (p. ej. dos canciones): una sola entrada
	const slugs = [...new Set(category.entradas.map((entry) => entry.film.slug))];
	return {
		'@type': 'ItemList',
		name: `${category.nombre} · ${edition.nombre}`,
		url: abs(`/categorias/${category.slug}/`, origin),
		itemListElement: slugs.map((slug, index) => ({
			'@type': 'ListItem',
			position: index + 1,
			url: abs(`/peliculas/${slug}/`, origin),
		})),
	};
}
