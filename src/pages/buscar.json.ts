import type { APIRoute } from 'astro';
import { categories, films, people, shortCategory, slugify } from '../lib/goya';

// Índice estático para el buscador de la cabecera (se descarga al abrirlo).
export const GET: APIRoute = () => {
	const items = [
		...films.map((film) => ({
			t: film.pelicula,
			s: [
				film.tmdb?.direccion.join(', '),
				// El título original solo aporta si es distinto (p. ej. «Les Braves» para Coward)
				film.tmdb && slugify(film.tmdb.titulo_original) !== film.slug && film.tmdb.titulo_original,
			]
				.filter(Boolean)
				.join(' · '),
			k: 'Película',
			u: `/peliculas/${film.slug}/`,
		})),
		...people.map((person) => ({
			t: person.nombre,
			s: [...new Set(person.nominaciones.map((n) => n.film.pelicula))].join(', '),
			k: 'Persona',
			u: `/personas/${person.slug}/`,
		})),
		...categories.map((category) => ({
			t: shortCategory(category.nombre),
			s: category.nombre,
			k: 'Categoría',
			u: `/categorias/${category.slug}/`,
		})),
	];
	return new Response(JSON.stringify(items), { headers: { 'Content-Type': 'application/json' } });
};
