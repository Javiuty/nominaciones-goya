// Descarga de TMDB la ficha, el póster y el fondo de cada título nominado,
// y la ficha y el retrato de cada persona nominada.
//
//   pnpm tmdb            -> solo lo que falta
//   pnpm tmdb --force    -> vuelve a consultarlo todo
//
// Necesita en .env una de estas dos variables:
//   TMDB_TOKEN=...    (API Read Access Token, v4)
//   TMDB_API_KEY=...  (API Key, v3)
//
// Resultados:
//   data/tmdb.json                    ficha de cada película por slug (o null)
//   data/tmdb-personas.json           ficha de cada persona por slug (o null)
//   src/assets/posters/<slug>.jpg     póster
//   src/assets/backdrops/<slug>.jpg   fotograma de fondo
//   src/assets/people/<slug>.jpg      retrato
//
// Las sinopsis y biografías que TMDB no tiene en español se completan a mano
// en data/textos-manuales.json (este script no lo toca).
//
// Para corregir una coincidencia errónea, pon el id de TMDB (o null para
// descartarla) en data/tmdb-overrides.json (películas) o en
// data/tmdb-personas-overrides.json (personas):
//   { "el-director": 123456, "rose": null }
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const file = (path) => new URL(path, ROOT);
const DATA_FILE = file('data/nominaciones_goya_2027.json');
const FILMS_OUT = file('data/tmdb.json');
const PEOPLE_OUT = file('data/tmdb-personas.json');
const POSTER_DIR = file('src/assets/posters/');
const BACKDROP_DIR = file('src/assets/backdrops/');
const PEOPLE_DIR = file('src/assets/people/');

const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p';
const LANG = 'es-ES';
const YEARS = [2025, 2026, 2027]; // años de estreno plausibles para esta edición
const SONG_CATEGORY = 'Mejor canción original'; // aquí «nominado» es una canción, no una persona
const force = process.argv.includes('--force');

const { TMDB_TOKEN, TMDB_API_KEY } = process.env;
if (!TMDB_TOKEN && !TMDB_API_KEY) {
	console.error('Falta TMDB_TOKEN o TMDB_API_KEY. Añádela a .env y ejecuta: pnpm tmdb');
	process.exit(1);
}

// Debe coincidir con slugify() de src/lib/goya.ts
const slugify = (text) =>
	text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/&/g, ' y ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

// Debe coincidir con splitNames() de src/lib/goya.ts
const splitNames = (nominado) => nominado.split(/\s+y\s+|,\s*/).map((name) => name.trim()).filter(Boolean);

const readJson = async (url, fallback) => (existsSync(url) ? JSON.parse(await readFile(url, 'utf8')) : fallback);
const writeJson = (url, data) => writeFile(url, JSON.stringify(data, null, '\t') + '\n');

async function tmdb(path, params = {}) {
	const url = new URL(API + path);
	for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
	if (!TMDB_TOKEN) url.searchParams.set('api_key', TMDB_API_KEY);
	for (let attempt = 0; ; attempt++) {
		const res = await fetch(url, {
			headers: { accept: 'application/json', ...(TMDB_TOKEN && { authorization: `Bearer ${TMDB_TOKEN}` }) },
		});
		if (res.status === 429 && attempt < 5) {
			await new Promise((resolve) => setTimeout(resolve, 1000 * (Number(res.headers.get('retry-after')) || 2)));
			continue;
		}
		if (res.status === 401) throw new Error('TMDB ha rechazado la credencial (401). Revisa .env.');
		if (!res.ok) throw new Error(`TMDB ${res.status} en ${path}`);
		return res.json();
	}
}

async function download(dir, slug, size, imagePath, refresh) {
	const target = new URL(`${slug}.jpg`, dir);
	if (!refresh && existsSync(target)) return;
	const res = await fetch(`${IMG}/${size}${imagePath}`);
	if (!res.ok) throw new Error(`No se pudo descargar la imagen (${res.status})`);
	await writeFile(target, Buffer.from(await res.arrayBuffer()));
}

const yearOf = (movie) => Number(movie.release_date?.slice(0, 4)) || null;

/** Si falta el texto en es-ES, lo busca en otra variante del español (p. ej. es-MX). */
async function spanishFallback(path, field) {
	const { translations } = await tmdb(`${path}/translations`);
	return translations.find((t) => t.iso_639_1 === 'es' && t.data[field])?.data[field] ?? null;
}

/* ---------- Películas ---------- */

/** Busca el título y devuelve { movie, confianza } o null. */
async function findMovie(title) {
	// "Geratzen den hori (Lo que queda)" -> prueba también cada parte por separado
	const queries = [title, ...title.split(/[()]/).map((part) => part.trim())].filter(
		(query, index, all) => query && all.indexOf(query) === index,
	);
	const wanted = new Set(queries.map(slugify));
	let fallback = null;

	for (const query of queries) {
		const { results } = await tmdb('/search/movie', { query, language: LANG, include_adult: 'false' });
		const exact = results.filter((m) => wanted.has(slugify(m.title)) || wanted.has(slugify(m.original_title)));
		const recentExact = exact.find((m) => YEARS.includes(yearOf(m)) || !m.release_date);
		if (recentExact) return { movie: recentExact, confianza: 'alta' };
		// Título exacto pero de otro año (posible homónima), o reciente con título parecido
		const recent = results.find((m) => YEARS.includes(yearOf(m)));
		fallback ??=
			(exact[0] && { movie: exact[0], confianza: 'dudosa: año distinto' }) ||
			(recent && { movie: recent, confianza: 'dudosa: título distinto' });
	}
	return fallback;
}

function pickTrailer(videos) {
	const score = (v) =>
		(v.type === 'Trailer' ? 8 : 0) + (v.iso_639_1 === 'es' ? 4 : 0) + (v.official ? 2 : 0) + (v.iso_3166_1 === 'ES' ? 1 : 0);
	const best = videos
		.filter((v) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'))
		.sort((a, b) => score(b) - score(a))[0];
	return best ? { youtube: best.key, nombre: best.name, idioma: best.iso_639_1 } : null;
}

function pickProviders(providers) {
	const es = providers?.results?.ES;
	if (!es) return null;
	const names = (list) => (list ?? []).map((p) => p.provider_name);
	const out = { enlace: es.link, suscripcion: names(es.flatrate), alquiler: names(es.rent), compra: names(es.buy) };
	return out.suscripcion.length || out.alquiler.length || out.compra.length ? out : null;
}

async function movieDetails(id, confianza) {
	const m = await tmdb(`/movie/${id}`, {
		language: LANG,
		append_to_response: 'credits,videos,watch/providers',
		include_video_language: 'es,en,null',
	});
	return {
		tmdb_id: m.id,
		confianza,
		titulo: m.title,
		titulo_original: m.original_title,
		fecha_estreno: m.release_date || null,
		sinopsis: m.overview || (await spanishFallback(`/movie/${m.id}`, 'overview')),
		duracion: m.runtime || null,
		generos: m.genres.map((g) => g.name),
		paises: m.production_countries.map((c) => c.iso_3166_1), // códigos ISO; la web los traduce
		idioma_original: m.original_language,
		direccion: m.credits.crew.filter((c) => c.job === 'Director').map((c) => c.name),
		reparto: m.credits.cast.slice(0, 8).map((c) => ({ nombre: c.name, personaje: c.character || null })),
		valoracion: m.vote_count ? m.vote_average : null,
		trailer: pickTrailer(m.videos?.results ?? []),
		donde_ver: pickProviders(m['watch/providers']), // datos de JustWatch, solo España
		poster_path: m.poster_path,
		backdrop_path: m.backdrop_path,
		url: `https://www.themoviedb.org/movie/${m.id}`,
	};
}

/* ---------- Personas ---------- */

async function personDetails(id, confianza) {
	const p = await tmdb(`/person/${id}`, { language: LANG, append_to_response: 'movie_credits' });
	const credits = [
		...p.movie_credits.cast.map((c) => ({ ...c, rol: c.character || 'Reparto' })),
		...p.movie_credits.crew
			.filter((c) => ['Director', 'Screenplay', 'Writer'].includes(c.job))
			.map((c) => ({ ...c, rol: { Director: 'Dirección', Screenplay: 'Guion', Writer: 'Guion' }[c.job] })),
	];
	// Una entrada por película, juntando los roles (p. ej. «Dirección, Guion»)
	const byMovie = new Map();
	for (const c of credits) {
		if (!c.release_date) continue;
		const entry = byMovie.get(c.id) ?? { tmdb_id: c.id, titulo: c.title, anio: Number(c.release_date.slice(0, 4)), roles: [] };
		if (!entry.roles.includes(c.rol)) entry.roles.push(c.rol);
		byMovie.set(c.id, entry);
	}
	return {
		tmdb_id: p.id,
		confianza,
		nombre: p.name,
		biografia: p.biography || (await spanishFallback(`/person/${p.id}`, 'biography')),
		nacimiento: p.birthday || null,
		lugar_nacimiento: p.place_of_birth || null,
		departamento: p.known_for_department || null,
		filmografia: [...byMovie.values()].sort((a, b) => b.anio - a.anio).slice(0, 12),
		ids_peliculas: [...new Set([...p.movie_credits.cast, ...p.movie_credits.crew].map((c) => c.id))],
		profile_path: p.profile_path,
		url: `https://www.themoviedb.org/person/${p.id}`,
	};
}

/** Busca a la persona y la da por buena solo si figura en los créditos de su película nominada. */
async function findPerson(name, filmIds) {
	const { results } = await tmdb('/search/person', { query: name, language: LANG, include_adult: 'false' });
	let first = null;
	for (const candidate of results.slice(0, 5)) {
		const info = await personDetails(candidate.id, 'alta');
		if (info.ids_peliculas.some((id) => filmIds.includes(id))) return info;
		first ??= info;
	}
	return first && { ...first, confianza: 'dudosa: no figura en los créditos de la película' };
}

/* ---------- Ejecución ---------- */

async function sync({ items, outFile, overridesFile, resolve, images, label }) {
	const out = await readJson(outFile, {});
	const overrides = await readJson(overridesFile, {});
	const report = { ok: 0, dudosa: [], sin: [], sinImagen: [] };

	for (const item of items) {
		const { slug, nombre } = item;
		const overridden = slug in overrides;
		try {
			if (force || overridden || !(slug in out)) out[slug] = await resolve(item, overridden ? overrides[slug] : undefined);
			const info = out[slug];
			if (!info) {
				report.sin.push(nombre);
				continue;
			}
			if (info.confianza.startsWith('dudosa')) {
				// No se descargan imágenes de coincidencias dudosas: mejor ninguna que una equivocada
				report.dudosa.push(`${nombre} -> ${info.titulo ?? info.nombre} ${info.url}`);
				continue;
			}
			report.ok++;
			for (const { dir, size, field, required } of images) {
				if (info[field]) await download(dir, slug, size, info[field], force || overridden);
				else if (required) report.sinImagen.push(nombre);
			}
		} catch (error) {
			await writeJson(outFile, out);
			console.error(`Error con «${nombre}»: ${error.message}`);
			process.exit(1);
		}
	}

	// Elimina entradas que ya no están en los datos
	const valid = new Set(items.map((item) => item.slug));
	for (const slug of Object.keys(out)) if (!valid.has(slug)) delete out[slug];
	await writeJson(outFile, out);

	console.log(`\n${label}: ${report.ok} de ${items.length} con coincidencia segura`);
	if (report.sinImagen.length) console.log(`  Sin imagen en TMDB (${report.sinImagen.length}):\n    ${report.sinImagen.join('\n    ')}`);
	if (report.dudosa.length) console.log(`  Dudosas, revisar (${report.dudosa.length}):\n    ${report.dudosa.join('\n    ')}`);
	if (report.sin.length) console.log(`  No encontradas (${report.sin.length}):\n    ${report.sin.join('\n    ')}`);
	return out;
}

const { peliculas } = JSON.parse(await readFile(DATA_FILE, 'utf8'));
for (const dir of [POSTER_DIR, BACKDROP_DIR, PEOPLE_DIR]) await mkdir(dir, { recursive: true });

const films = await sync({
	label: 'Películas',
	items: peliculas.map((p) => ({ slug: slugify(p.pelicula), nombre: p.pelicula })),
	outFile: FILMS_OUT,
	overridesFile: file('data/tmdb-overrides.json'),
	async resolve({ nombre }, override) {
		if (override === null) return null;
		if (override) return movieDetails(override, 'manual');
		const found = await findMovie(nombre);
		return found ? movieDetails(found.movie.id, found.confianza) : null;
	},
	images: [
		{ dir: POSTER_DIR, size: 'w780', field: 'poster_path', required: true },
		{ dir: BACKDROP_DIR, size: 'w1280', field: 'backdrop_path', required: false },
	],
});

const people = new Map();
for (const p of peliculas) {
	const filmId = films[slugify(p.pelicula)]?.tmdb_id;
	for (const { categoria, nominado } of p.categorias) {
		if (!nominado || categoria === SONG_CATEGORY) continue;
		for (const nombre of splitNames(nominado)) {
			const person = people.get(slugify(nombre)) ?? { slug: slugify(nombre), nombre, filmIds: [] };
			if (filmId) person.filmIds.push(filmId);
			people.set(person.slug, person);
		}
	}
}

await sync({
	label: 'Personas',
	items: [...people.values()],
	outFile: PEOPLE_OUT,
	overridesFile: file('data/tmdb-personas-overrides.json'),
	async resolve({ nombre, filmIds }, override) {
		if (override === null) return null;
		if (override) return personDetails(override, 'manual');
		return findPerson(nombre, filmIds);
	},
	images: [{ dir: PEOPLE_DIR, size: 'w500', field: 'profile_path', required: true }],
});

console.log('\nCorrige lo que haga falta en los archivos *-overrides.json y vuelve a ejecutar pnpm tmdb.');
