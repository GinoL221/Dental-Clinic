# Despliegue en VPS

Runbook para publicar Dental Clinic como demo de portfolio en una VPS propia con Docker Compose, detrás de un Caddy que ya está corriendo.

- **URL pública:** `https://dental-clinic.ginolencina.com.ar`
- **Stack:** MySQL 8.4, backend Spring Boot y frontend SvelteKit (`adapter-node`). Las imágenes se construyen en la VPS.
- **Modo demo:** `APP_DEMO_ENABLED=true` siembra las 3 cuentas sintéticas y muestra la tarjeta de credenciales en la landing.

## Topología

```text
Internet ──443──▶ Caddy (stack propio, red `web`)
                    │
                    ▼  dental-clinic-frontend:3000   (redes: web + internal)
                    │
                    ▼  dental-clinic-backend:8080    (red: internal)
                    │
                    ▼  mysql:3306                     (red: internal, volumen mysql-data)
```

- Ningún servicio publica puertos en el host. Docker escribe sus propias reglas de iptables y saltea UFW, así que solo Caddy publica 80/443.
- La red `internal` es `internal: true`: MySQL y el backend no tienen salida a internet ni son alcanzables desde otros stacks.
- El frontend llama al backend por el nombre de contenedor `dental-clinic-backend`, no por el nombre de servicio, para no chocar con servicios `backend` de otros stacks conectados a `web`.
- Límites de memoria: MySQL 640 MB, backend 768 MB (la JVM usa hasta el 55 % como heap) y frontend 256 MB.

## Requisitos previos en la VPS

- Docker CE con el plugin `docker compose`.
- Caddy corriendo en su propio stack y dueño de la red externa `web`.
- Registro DNS que resuelva `dental-clinic.ginolencina.com.ar` a la VPS (el comodín `*` alcanza).

## Variables de entorno

Crear `deploy/vps/.env` **solo en la VPS** (está ignorado por git) con permisos `600`. Compose aborta si falta una variable obligatoria.

| Variable                           | Obligatoria | Uso                                                                                    |
| ---------------------------------- | ----------- | -------------------------------------------------------------------------------------- |
| `PUBLIC_ORIGIN`                    | Sí          | `https://dental-clinic.ginolencina.com.ar`; alimenta `ORIGIN` y `CORS_ALLOWED_ORIGINS` |
| `MYSQL_PASSWORD`                   | Sí          | Contraseña del usuario de la aplicación                                                |
| `MYSQL_ROOT_PASSWORD`              | Sí          | Contraseña de root de MySQL (healthcheck y backups)                                    |
| `JWT_SECRET`                       | Sí          | Base64 que decodifique a 32 bytes o más; el backend no arranca si no cumple            |
| `BFF_SHARED_SECRET`                | Sí          | Secreto compartido frontend ↔ backend para propagar la IP del cliente al rate limit    |
| `MYSQL_DATABASE`                   | No          | Default `dental_clinic`                                                                |
| `MYSQL_USER`                       | No          | Default `dental`                                                                       |
| `APP_DEMO_ENABLED`                 | No          | Default `true`; poner `false` para un despliegue sin cuentas demo                      |
| `APP_DEMO_RESET_ENABLED`           | No          | Default `false`; poner `true` para resetear el dataset demo una vez al día (requiere `APP_DEMO_ENABLED=true`) |
| `APP_DEMO_RESET_CRON`              | No          | Default `0 0 4 * * *` (cron de Spring para el reset diario; corre después del backup de las 03:15) |
| `APP_DEMO_RESET_ZONE`              | No          | Default `America/Argentina/Buenos_Aires`; zona horaria IANA para `APP_DEMO_RESET_CRON` |
| `APP_AUTH_RATE_LIMIT_MAX_REQUESTS` | No          | Default `60` pedidos por ventana en los endpoints de auth                              |

Para generar los secretos, usá valores hexadecimales en las contraseñas: un `$` dentro del `.env` se interpreta como interpolación.

```bash
openssl rand -base64 48   # JWT_SECRET
openssl rand -hex 32      # MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, BFF_SHARED_SECRET
```

`MYSQL_PASSWORD` y `MYSQL_ROOT_PASSWORD` solo se aplican cuando se crea el volumen. Cambiarlas después en `.env` no cambia la base: hay que hacer `ALTER USER` dentro de MySQL.

## Primer despliegue

1. Clonar el repositorio en la carpeta de stacks:

   ```bash
   git clone https://github.com/GinoL221/Dental-Clinic.git ~/stacks/dental-clinic
   ```

2. Crear `~/stacks/dental-clinic/deploy/vps/.env` y dejarlo con `chmod 600`. Pegar texto largo en la terminal de la VPS puede romper líneas: conviene escribirlo en el equipo local y copiarlo con `scp`.
3. Construir y levantar el stack:

   ```bash
   cd ~/stacks/dental-clinic/deploy/vps
   docker compose up -d --build
   docker compose ps
   ```

   El build de Maven tarda varios minutos y consume RAM; la swap de la VPS absorbe el pico. El backend tarda hasta ~90 s en reportarse `healthy` en el primer arranque porque Flyway crea el esquema.

4. Agregar el sitio en `~/stacks/caddy/Caddyfile`:

   ```caddyfile
   dental-clinic.ginolencina.com.ar {
   	reverse_proxy dental-clinic-frontend:3000
   }
   ```

5. Reiniciar Caddy con `docker compose restart` dentro de `~/stacks/caddy`. Se usa `restart` y no `reload` porque el Caddyfile está montado como archivo suelto.
6. Verificar desde afuera:

   ```bash
   curl -sSI https://dental-clinic.ginolencina.com.ar | head -1
   ```

## Actualizar

```bash
cd ~/stacks/dental-clinic
git pull --ff-only
cd deploy/vps
docker compose up -d --build
docker image prune -f
```

Las migraciones Flyway nuevas se aplican solas al arrancar el backend (`ddl-auto=validate` impide que Hibernate toque el esquema). Antes de actualizar a una versión con migraciones, corré un backup.

## Backups

`backup.sh` vuelca la base con `mysqldump --single-transaction`, la comprime en `deploy/vps/backups/` (permisos `600`, ignorado por git) y borra los dumps de más de 14 días. La contraseña se lee dentro del contenedor y no aparece en la lista de procesos del host.

```bash
~/stacks/dental-clinic/deploy/vps/backup.sh
```

Para programarlo todos los días a las 03:15, primero creá la carpeta del log (cron redirige la salida antes de que el script la cree):

```bash
mkdir -p ~/stacks/dental-clinic/deploy/vps/backups
```

Después agregá esta línea con `crontab -e`, en el crontab de un usuario del grupo `docker`:

```cron
15 3 * * * $HOME/stacks/dental-clinic/deploy/vps/backup.sh >>$HOME/stacks/dental-clinic/deploy/vps/backups/backup.log 2>&1
```

Variables opcionales: `BACKUP_DIR` (destino) y `BACKUP_RETENTION_DAYS` (default `14`). Los dumps viven en el mismo disco que la base: para sobrevivir a la pérdida de la VPS, copialos periódicamente a otro equipo, por ejemplo con `scp vps-hostgator:~/stacks/dental-clinic/deploy/vps/backups/*.sql.gz .`.

### Restaurar

El dump incluye `DROP DATABASE` y `CREATE DATABASE`: restaurar reemplaza la base completa. Eso evita que tablas creadas por migraciones posteriores sobrevivan a un rollback y hagan fallar Flyway. Los permisos del usuario de la aplicación se conservan.

```bash
cd ~/stacks/dental-clinic/deploy/vps
docker compose stop frontend backend
gunzip -c backups/<archivo>.sql.gz |
  docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot'
docker compose start backend frontend
```

## Operación

| Tarea                 | Comando (desde `deploy/vps`)                |
| --------------------- | ------------------------------------------- |
| Estado y healthchecks | `docker compose ps`                         |
| Logs del backend      | `docker compose logs -f --tail=200 backend` |
| Consumo de memoria    | `docker stats --no-stream`                  |
| Bajar el stack        | `docker compose down`                       |

**Nunca** uses `docker compose down -v`: borra el volumen `mysql-data` con toda la base.

## Probar el stack en local

El stack no publica puertos, así que no choca con nada de tu equipo. Para probarlo sin Caddy, usá una red descartable en lugar de `web`. Las variables obligatorias tienen que estar exportadas en la shell (o en un `.env` descartable). **No** corras esta receta en la VPS: los `container_name` fijos chocarían con el stack real.

```bash
docker network create dental-clinic-local-test
cd deploy/vps
CADDY_NETWORK=dental-clinic-local-test docker compose -p dental-clinic-test up -d --build
docker run --rm --network dental-clinic-local-test busybox wget -qO- http://dental-clinic-frontend:3000/ | head -5
CADDY_NETWORK=dental-clinic-local-test docker compose -p dental-clinic-test down -v
docker network rm dental-clinic-local-test
```

Ese `down -v` es seguro solo porque el proyecto `dental-clinic-test` es descartable.
