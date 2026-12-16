-- Cambia la fecha límite de la quiniela en una tabla ya creada.
-- Debe coincidir con "cierre" en data/quiniela.json.
-- Pégalo en Supabase > SQL Editor > New query y pulsa Run.

drop policy "Participar hasta el cierre" on public.quiniela;

create policy "Participar hasta el cierre" on public.quiniela
	for insert to anon
	with check (now() < timestamptz '2027-02-05 23:59:00+01');
