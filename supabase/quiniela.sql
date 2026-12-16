-- Tabla de participaciones de la quiniela.
-- Pégalo en Supabase > SQL Editor > New query y pulsa Run.

create table public.quiniela (
	id bigint generated always as identity primary key,
	created_at timestamptz not null default now(),
	nombre text not null check (char_length(nombre) between 2 and 80),
	email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 160),
	pronosticos jsonb not null check (jsonb_typeof(pronosticos) = 'object' and pg_column_size(pronosticos) < 4000),
	desempate smallint not null check (desempate between 1 and 20),
	acepta_bases boolean not null check (acepta_bases)
);

-- Una sola participación por email (sin distinguir mayúsculas).
create unique index quiniela_email_unico on public.quiniela (lower(email));

-- La web usa la clave pública (rol anon): solo puede INSERTAR, y solo estas
-- columnas. Así nadie puede leer los emails de los demás ni falsear la fecha
-- de envío, que es el segundo criterio de desempate.
alter table public.quiniela enable row level security;
revoke all on public.quiniela from anon, authenticated;
grant insert (nombre, email, pronosticos, desempate, acepta_bases) on public.quiniela to anon;

-- La clave secreta (rol service_role) es la que usa `pnpm quiniela` para leer
-- las participaciones. Se concede aquí por si el proyecto se creó sin
-- «Grant API access to new tables automatically».
grant all on public.quiniela to service_role;

-- Se aceptan envíos hasta el cierre. Si cambias "cierre" en data/quiniela.json,
-- cambia también esta fecha (drop policy + create policy).
create policy "Participar hasta el cierre" on public.quiniela
	for insert to anon
	with check (now() < timestamptz '2027-02-05 23:59:00+01');
