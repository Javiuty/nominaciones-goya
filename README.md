# Nominaciones Premios Goya 2027

Web estática hecha con [Astro](https://astro.build) y Tailwind CSS 4 que presenta las nominaciones a los Premios Goya 2027: películas, categorías y personas nominadas, con pósteres, fichas, tráileres y plataformas obtenidos de TMDB.

## Puesta en marcha

Requiere Node 22.23.4 o superior (ver `.nvmrc`) y pnpm.

```sh
pnpm install
pnpm dev        # servidor de desarrollo
pnpm build      # genera el sitio en dist/ (necesita red para descargar las fuentes)
pnpm preview    # sirve dist/ en local
pnpm astro check  # comprobación de tipos
```

## Datos

| Archivo | Qué contiene | Cómo se edita |
| --- | --- | --- |
| `data/nominaciones_goya_2027.json` | Nominaciones (fuente: RTVE), fecha y lugar de la gala | A mano |
| `data/tmdb.json` | Ficha de cada película | Lo genera `pnpm tmdb` |
| `data/tmdb-personas.json` | Ficha de cada persona nominada | Lo genera `pnpm tmdb` |
| `data/tmdb-overrides.json` | Correcciones manuales de películas (`slug` → id de TMDB) | A mano |
| `data/tmdb-personas-overrides.json` | Correcciones manuales de personas (opcional) | A mano |

Las imágenes descargadas se guardan en `src/assets/posters/`, `src/assets/backdrops/` y `src/assets/people/`, con el slug como nombre de archivo. Si una película no tiene póster, la web compone un cartel tipográfico con su título.

### Actualizar los datos de TMDB

1. Crea una clave en <https://www.themoviedb.org/settings/api> y guárdala en `.env` (no se sube al repositorio):

   ```
   TMDB_TOKEN=tu_token_de_lectura_v4
   ```

   También vale `TMDB_API_KEY` con la clave v3.

2. Ejecuta el script:

   ```sh
   pnpm tmdb           # solo lo que falta
   pnpm tmdb --force   # vuelve a descargarlo todo
   ```

Al terminar lista las coincidencias dudosas o no encontradas. Se corrigen poniendo el id de TMDB (o `null` para descartar) en el archivo de overrides correspondiente y volviendo a ejecutar el script. Las personas solo se dan por buenas si figuran en los créditos de su película nominada.

### La gala

`fecha_gala` y `lugar_gala` (opcionales) activan la cuenta atrás de la portada, que se calcula en el navegador.

Para publicar el palmarés, añade `"ganador": true` a la candidatura premiada:

```json
{ "categoria": "Mejor dirección", "nominado": "Pedro Almodóvar", "ganador": true }
```

Con el primer ganador la portada pasa a «El palmarés», aparece la sección «Las premiadas» y se marcan con ★ Goya las tarjetas, categorías, fichas y personas.

## Quiniela

`/quiniela/` permite pronosticar los ganadores de las categorías listadas en `data/quiniela.json` (premio, fecha de cierre, pregunta de desempate y datos del organizador, que aparecen en `/quiniela/bases/`). Las participaciones se guardan en Supabase.

1. Crea un proyecto en <https://supabase.com> y ejecuta `supabase/quiniela.sql` en el SQL Editor. La tabla solo admite inserciones desde la web: nadie puede leer los emails con la clave pública.
2. Copia en `.env` la URL y la clave pública del proyecto (ver `.env.example`):

   ```
   PUBLIC_SUPABASE_URL=https://xxxxxxxx.supabase.co
   PUBLIC_SUPABASE_KEY=sb_publishable_xxxxxxxx
   ```

3. Tras la gala, marca los ganadores (`"ganador": true`) y calcula la clasificación:

   ```sh
   pnpm quiniela                       # lee de Supabase; necesita SUPABASE_SECRET_KEY en .env
   pnpm quiniela --archivo datos.json  # o de un JSON exportado
   ```

Gana quien más categorías acierte; los empates se resuelven por la pregunta de desempate y, después, por el envío más temprano. Si cambias `cierre` en `data/quiniela.json`, cambia también la fecha en `supabase/cambiar-cierre.sql` y ejecútalo en Supabase.

## Despliegue con Docker

La imagen compila el sitio y lo sirve con nginx. Necesita en `.env` los tres valores públicos (`SITE_URL`, `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_KEY`), que quedan incrustados en la web al compilar; el `.env` en sí no entra en la imagen.

```sh
docker compose up -d --build   # compila y arranca
docker compose logs -f web     # registros
docker compose down            # detiene
```

El contenedor escucha en `127.0.0.1:8080` (cámbialo con `WEB_PORT` en `.env`); delante debe ir un proxy inverso con HTTPS para el dominio. Como el sitio es estático, cualquier cambio en los datos (por ejemplo, marcar ganadores) requiere volver a ejecutar `docker compose up -d --build`.

## Estructura

```text
data/                    datos de nominaciones y de TMDB
scripts/fetch-tmdb.mjs   descarga de fichas e imágenes
src/lib/goya.ts          carga y cruce de los datos (películas, categorías, personas)
src/components/          Poster, PosterCard, Backdrop, Portrait, Trailer, Search…
src/layouts/Layout.astro cabecera, buscador y pie
src/pages/               portada, /peliculas, /categorias, /personas, 404 y buscar.json
src/styles/global.css    tema (colores y tipografías)
```

## Licencia

El código de este proyecto se publica bajo la [licencia MIT](LICENSE).

La licencia cubre solo el código. Los pósteres, fotogramas, retratos, sinopsis y biografías proceden de TMDB y pertenecen a sus respectivos titulares; no se pueden reutilizar al amparo de esta licencia.

## Créditos

Las nominaciones proceden de RTVE. Las imágenes y fichas usan la API de [TMDB](https://www.themoviedb.org/); este sitio no está avalado ni certificado por TMDB. La disponibilidad en plataformas procede de JustWatch.
