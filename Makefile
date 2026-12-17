# Uso:
#   make deploy   baja los últimos cambios y reconstruye la web desde cero (sin caché)
#   make logs     registros del contenedor
#   make down     detiene la web
#
# deploy:
#   - git pull --ff-only: si la rama local y la de GitHub han divergido, se para en vez de mezclar
#   - docker image prune: borra las imágenes antiguas que deja cada build sin caché

.PHONY: deploy logs down

deploy:
	git pull --ff-only
	docker compose build --no-cache
	docker compose up -d
	docker image prune -f

logs:
	docker compose logs -f web

down:
	docker compose down
