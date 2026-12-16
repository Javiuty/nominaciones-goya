// Calcula la clasificación de la quiniela con los ganadores marcados
// ("ganador": true) en data/nominaciones_goya_2027.json.
//
//   pnpm quiniela                      -> lee las participaciones de Supabase
//   pnpm quiniela --archivo datos.json -> las lee de un JSON exportado (array de filas)
//
// Para leer de Supabase necesita en .env:
//   PUBLIC_SUPABASE_URL=...
//   SUPABASE_SECRET_KEY=...   (clave secreta / service_role; NO la publiques)
import { readFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const readJson = async (path) => JSON.parse(await readFile(new URL(path, ROOT), 'utf8'));

// Deben coincidir con slugify() y entryId() de src/lib/goya.ts
const slugify = (text) =>
	text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/&/g, ' y ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
const entryId = (pelicula, nominado) => (nominado ? `${slugify(pelicula)}--${slugify(nominado)}` : slugify(pelicula));

async function loadEntries() {
	const fileIndex = process.argv.indexOf('--archivo');
	if (fileIndex !== -1) return JSON.parse(await readFile(process.argv[fileIndex + 1], 'utf8'));

	const { PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
	if (!url || !key) {
		console.error('Faltan PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY en .env (o usa --archivo datos.json).');
		process.exit(1);
	}
	const rows = [];
	for (let from = 0; ; from += 1000) {
		const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/quiniela?select=*&order=created_at.asc`, {
			headers: {
				apikey: key,
				...(key.startsWith('eyJ') && { Authorization: `Bearer ${key}` }),
				Range: `${from}-${from + 999}`,
			},
		});
		if (!res.ok) {
			console.error(`Supabase respondió ${res.status}: ${await res.text()}`);
			process.exit(1);
		}
		const page = await res.json();
		rows.push(...page);
		if (page.length < 1000) return rows;
	}
}

const { peliculas } = await readJson('data/nominaciones_goya_2027.json');
const config = await readJson('data/quiniela.json');

// Ganador de cada categoría de la quiniela y premios por película
const winners = new Map(); // slug de categoría -> id de la candidatura ganadora
let maxAwards = 0;
for (const film of peliculas) {
	maxAwards = Math.max(maxAwards, film.categorias.filter((c) => c.ganador).length);
	for (const c of film.categorias) {
		if (c.ganador && config.categorias.includes(c.categoria)) winners.set(slugify(c.categoria), entryId(film.pelicula, c.nominado));
	}
}
const pending = config.categorias.filter((nombre) => !winners.has(slugify(nombre)));
const closing = Date.parse(config.cierre);

const entries = await loadEntries();
const ranking = entries
	.filter((entry) => Date.parse(entry.created_at) < closing)
	.map((entry) => ({
		...entry,
		aciertos: [...winners].filter(([slug, id]) => entry.pronosticos?.[slug] === id).length,
		distancia: Math.abs(entry.desempate - maxAwards),
	}))
	// 1.º aciertos, 2.º cercanía en la pregunta de desempate, 3.º envío más temprano
	.sort((a, b) => b.aciertos - a.aciertos || a.distancia - b.distancia || Date.parse(a.created_at) - Date.parse(b.created_at));

console.log(`Participaciones válidas: ${ranking.length} (${entries.length - ranking.length} fuera de plazo)`);
console.log(`Categorías resueltas: ${winners.size} de ${config.categorias.length}`);
if (pending.length) console.log(`  Pendientes de marcar ganador: ${pending.join(', ')}`);
console.log(`Respuesta de desempate (Goyas de la película más premiada): ${maxAwards}\n`);

if (!ranking.length) process.exit(0);
console.table(
	ranking.slice(0, 20).map((entry, index) => ({
		puesto: index + 1,
		nombre: entry.nombre,
		email: entry.email,
		aciertos: entry.aciertos,
		desempate: `${entry.desempate} (a ${entry.distancia})`,
		enviada: new Date(entry.created_at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' }),
	})),
);

const [first] = ranking;
if (pending.length) console.log('\nClasificación provisional: aún faltan ganadores por marcar.');
else console.log(`\nGana la quiniela: ${first.nombre} <${first.email}> con ${first.aciertos} aciertos.`);
