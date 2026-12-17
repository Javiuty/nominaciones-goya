import raw from '../../data/nominaciones_goya_2027.json';
import tmdbRaw from '../../data/tmdb.json';
import tmdbPeopleRaw from '../../data/tmdb-personas.json';
import manualRaw from '../../data/textos-manuales.json';
import quinielaRaw from '../../data/quiniela.json';

/* ---------- Tipos ---------- */

export interface Nomination {
	categoria: string;
	nominado?: string;
	/** Se marca a mano en data/nominaciones_goya_2027.json la noche de la gala. */
	ganador?: boolean;
}

export interface TmdbInfo {
	tmdb_id: number;
	titulo: string;
	titulo_original: string;
	fecha_estreno: string | null;
	sinopsis: string | null;
	/** Procedencia de la sinopsis cuando viene de data/textos-manuales.json */
	sinopsis_origen?: string;
	duracion: number | null;
	generos: string[];
	/** Códigos ISO 3166-1 de los países de producción */
	paises: string[];
	direccion: string[];
	reparto: { nombre: string; personaje: string | null }[];
	valoracion: number | null;
	trailer: { youtube: string; nombre: string; idioma: string } | null;
	/** Disponibilidad en España (datos de JustWatch a través de TMDB) */
	donde_ver: { enlace: string; suscripcion: string[]; alquiler: string[]; compra: string[] } | null;
	url: string;
}

export interface TmdbPerson {
	tmdb_id: number;
	nombre: string;
	biografia: string | null;
	/** Procedencia de la biografía cuando viene de data/textos-manuales.json */
	biografia_origen?: string;
	nacimiento: string | null;
	lugar_nacimiento: string | null;
	departamento: string | null;
	filmografia: { tmdb_id: number; titulo: string; anio: number; roles: string[] }[];
	url: string;
}

export type FilmType = 'ficcion' | 'animacion' | 'documental' | 'corto' | 'europea' | 'iberoamericana';

export interface Film {
	posicion: number;
	pelicula: string;
	nominaciones: number;
	categorias: Nomination[];
	pais?: string;
	slug: string;
	tipo: FilmType;
	/** Número de premios ganados (0 hasta que se marquen ganadores). */
	premios: number;
	/** Ficha de TMDB (data/tmdb.json, generada con `pnpm tmdb`); null si no hay coincidencia. */
	tmdb: TmdbInfo | null;
}

export interface CategoryEntry {
	/** Identificador estable de la candidatura (lo guarda la quiniela). */
	id: string;
	film: Film;
	nominado?: string;
	ganador: boolean;
	personas: Person[];
}

export interface Category {
	nombre: string;
	slug: string;
	entradas: CategoryEntry[];
}

export interface Person {
	nombre: string;
	slug: string;
	nominaciones: { categoria: string; film: Film; ganador: boolean }[];
	tmdb: TmdbPerson | null;
}

/* ---------- Utilidades ---------- */

export function slugify(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/&/g, ' y ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

/** "Javier Calvo y Javier Ambrossi" -> ["Javier Calvo", "Javier Ambrossi"] */
export function splitNames(nominado: string): string[] {
	return nominado
		.split(/\s+y\s+|,\s*/)
		.map((name) => name.trim())
		.filter(Boolean);
}

/** Debe coincidir con entryId() de scripts/quiniela-resultados.mjs */
export const entryId = (pelicula: string, nominado?: string) =>
	nominado ? `${slugify(pelicula)}--${slugify(nominado)}` : slugify(pelicula);

/** En esta categoría «nominado» es el título de una canción, no una persona. */
const SONG_CATEGORY = 'Mejor canción original';

const regionNames = new Intl.DisplayNames('es', { type: 'region' });

export function countryName(code: string): string {
	try {
		return regionNames.of(code) ?? code;
	} catch {
		return code;
	}
}

export const listFormat = new Intl.ListFormat('es', { style: 'long', type: 'conjunction' });

const longDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeZone: 'UTC' });
export const formatDate = (iso: string) => longDate.format(new Date(iso));

export const nominationsLabel = (n: number) => (n === 1 ? '1 nominación' : `${n} nominaciones`);
export const awardsLabel = (n: number) => (n === 1 ? '1 Goya' : `${n} Goyas`);

/** "Mejor dirección de arte" -> "Dirección de arte" */
export function shortCategory(nombre: string): string {
	const short = nombre.replace(/^Mejor(es)?\s+/i, '');
	return short.charAt(0).toUpperCase() + short.slice(1);
}

export function hash(text: string): number {
	let h = 5381;
	for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
	return h;
}

/* ---------- Películas ---------- */

export const filmTypes: { id: FilmType; label: string }[] = [
	{ id: 'ficcion', label: 'Ficción' },
	{ id: 'animacion', label: 'Animación' },
	{ id: 'documental', label: 'Documental' },
	{ id: 'corto', label: 'Cortometrajes' },
	{ id: 'europea', label: 'Europeas' },
	{ id: 'iberoamericana', label: 'Iberoamericanas' },
];

function filmType(categorias: Nomination[]): FilmType {
	const has = (text: string) => categorias.some((c) => c.categoria.toLowerCase().includes(text));
	if (has('cortometraje')) return 'corto';
	if (has('película europea')) return 'europea';
	if (has('película iberoamericana')) return 'iberoamericana';
	if (has('película documental')) return 'documental';
	if (has('película de animación')) return 'animacion';
	return 'ficcion';
}

type RawFilm = Pick<Film, 'posicion' | 'pelicula' | 'nominaciones' | 'categorias' | 'pais'>;
const tmdbBySlug = tmdbRaw as unknown as Record<string, TmdbInfo | null>;
const tmdbPeopleBySlug = tmdbPeopleRaw as unknown as Record<string, TmdbPerson | null>;

// Textos escritos a mano para lo que TMDB no tiene en español; tienen prioridad.
const manual = manualRaw as unknown as {
	peliculas: Record<string, { sinopsis: string; origen?: string }>;
	personas: Record<string, { biografia: string; origen?: string }>;
};

function filmInfo(slug: string): TmdbInfo | null {
	const info = tmdbBySlug[slug] ?? null;
	const text = manual.peliculas[slug];
	return info && text ? { ...info, sinopsis: text.sinopsis, sinopsis_origen: text.origen } : info;
}

function personInfo(slug: string): TmdbPerson | null {
	const info = tmdbPeopleBySlug[slug] ?? null;
	const text = manual.personas[slug];
	return info && text ? { ...info, biografia: text.biografia, biografia_origen: text.origen } : info;
}

export const films: Film[] = (raw.peliculas as RawFilm[]).map((film) => {
	const slug = slugify(film.pelicula);
	return {
		...film,
		slug,
		tipo: filmType(film.categorias),
		premios: film.categorias.filter((c) => c.ganador).length,
		tmdb: filmInfo(slug),
	};
});

export const filmByTmdbId = new Map(films.flatMap((film) => (film.tmdb ? [[film.tmdb.tmdb_id, film] as const] : [])));

/** Hay al menos un ganador marcado: la web pasa a «modo palmarés». */
export const hasWinners = films.some((film) => film.premios > 0);

/* ---------- Personas y categorías ---------- */

const peopleMap = new Map<string, Person>();
const categoryMap = new Map<string, Category>();

for (const film of films) {
	for (const { categoria, nominado, ganador = false } of film.categorias) {
		const personas: Person[] = [];
		if (nominado && categoria !== SONG_CATEGORY) {
			for (const nombre of splitNames(nominado)) {
				const slug = slugify(nombre);
				let person = peopleMap.get(slug);
				if (!person) {
					person = { nombre, slug, nominaciones: [], tmdb: personInfo(slug) };
					peopleMap.set(slug, person);
				}
				person.nominaciones.push({ categoria, film, ganador });
				personas.push(person);
			}
		}

		let category = categoryMap.get(categoria);
		if (!category) {
			category = { nombre: categoria, slug: slugify(categoria), entradas: [] };
			categoryMap.set(categoria, category);
		}
		category.entradas.push({ id: entryId(film.pelicula, nominado), film, nominado, ganador, personas });
	}
}

// Orden de la lista de nominaciones de la Academia (en los datos vienen según aparecen las películas).
// Una categoría que no esté aquí (p. ej. nueva en otra edición) va al final, sin romper nada.
const CATEGORY_ORDER = [
	'Mejor película',
	'Mejor dirección',
	'Mejor dirección novel',
	'Mejor guion original',
	'Mejor guion adaptado',
	'Mejor música original',
	'Mejor canción original',
	'Mejor actriz protagonista',
	'Mejor actor protagonista',
	'Mejor actriz de reparto',
	'Mejor actor de reparto',
	'Mejor actriz revelación',
	'Mejor actor revelación',
	'Mejor dirección de producción',
	'Mejor dirección de fotografía',
	'Mejor montaje',
	'Mejor dirección de arte',
	'Mejor diseño de vestuario',
	'Mejor maquillaje y peluquería',
	'Mejor sonido',
	'Mejores efectos especiales',
	'Mejor película de animación',
	'Mejor película documental',
	'Mejor película iberoamericana',
	'Mejor película europea',
	'Mejor cortometraje de ficción',
	'Mejor cortometraje documental',
	'Mejor cortometraje de animación',
];
const categoryRank = (nombre: string) => {
	const rank = CATEGORY_ORDER.indexOf(nombre);
	return rank === -1 ? CATEGORY_ORDER.length : rank;
};

export const categories: Category[] = [...categoryMap.values()].sort(
	(a, b) => categoryRank(a.nombre) - categoryRank(b.nombre),
);
export const people: Person[] = [...peopleMap.values()];

export const categorySlug = (nombre: string) => categoryMap.get(nombre)?.slug ?? slugify(nombre);

/** Personas de una candidatura concreta (vacío si es una canción o no hay nombre). */
export function peopleOf(categoria: string, nominado?: string): Person[] {
	if (!nominado || categoria === SONG_CATEGORY) return [];
	return splitNames(nominado).flatMap((nombre) => peopleMap.get(slugify(nombre)) ?? []);
}

/* ---------- Edición ---------- */

// Campos opcionales de data/nominaciones_goya_2027.json
const { fecha_gala: galaISO, lugar_gala: galaLugar } = raw as { fecha_gala?: string; lugar_gala?: string };

export const edition = {
	nombre: raw.edicion,
	/** Gala de entrega; null si los datos no traen `fecha_gala`. */
	gala: galaISO ? { iso: galaISO, fecha: formatDate(galaISO), lugar: galaLugar ?? null } : null,
	fuente: raw.fuente,
	totalCategorias: raw.total_categorias,
	totalNominaciones: raw.total_nominaciones,
	totalTitulos: raw.total_titulos,
};

/* ---------- Quiniela ---------- */

const closing = new Date(quinielaRaw.cierre);

export const quiniela = {
	premio: quinielaRaw.premio,
	premioDetalle: quinielaRaw.premio_detalle,
	cierreISO: quinielaRaw.cierre,
	/** "6 de febrero de 2027, 20:00" (hora peninsular) */
	cierre: new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(closing),
	categorias: quinielaRaw.categorias.map((nombre) => {
		const category = categoryMap.get(nombre);
		if (!category) throw new Error(`data/quiniela.json: la categoría «${nombre}» no existe en las nominaciones`);
		return category;
	}),
	desempate: quinielaRaw.desempate,
	organizador: {
		nombre: quinielaRaw.organizador.nombre.trim() || null,
		email: quinielaRaw.organizador.email.trim() || null,
	},
	/** Respuesta correcta a la pregunta de desempate; null hasta que haya ganadores. */
	maxPremios: hasWinners ? Math.max(...films.map((film) => film.premios)) : null,
};
