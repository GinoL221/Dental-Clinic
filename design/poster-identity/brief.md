# Dental Clinic: identidad «Afiche de escuela»

Base elegida y aprobada por el usuario para renovar y estandarizar todo el front. Boceto origen reconstruido y refinado en `01-portada.html`, `02-base-comun.html` y `03-turnos-administracion.html`.

## Decisiones aprobadas por el usuario

- **Marca unificada**: mismos colores y mismo logo (`Logo.webp` redibujado en vectorial). Toda ilustración de muela en la aplicación (hero, estados vacíos y estados de error) reutiliza exactamente la silueta y proporción de trazo del logo para no competir con la marca; no se repite una segunda muela en la sección de odontólogos (se reemplaza por un espejo dental geométrico).
- **Portada orientada a pacientes**: habla como clínica real; la información técnica y los accesos demo van en una sección separada (`#proyecto`) antes de un único pie de página al final real del documento.
- **Botones y filtros**: botones en píldora completa (`999px`) y botones de icono circulares (`50%`) para separar visualmente acciones de campos (`12px`) y chips de estado (`8px`). Secundarios sobre blanco con relleno `--mint` en hover; filtros de estado en riel píldora sobre `--mint-pale`.
- **Avisos minimalistas de 3 niveles**:
  1. *Información / Confirmación*: superficie `--white` limpia, borde `1px solid var(--line)`, icono semántico directo (`--blue-dark` / `--ok`), título en `--ink` y cuerpo en `--ink-2`.
  2. *Advertencia*: superficie `--white` con borde `2px solid var(--warn-line)`, sello circular `--warn-accent` con icono en `--ink`, título en `--warn` y texto en `--ink`.
  3. *Error crítico*: bloque sólido `--danger` con texto e icono `--white` y acción píldora blanca de alto contraste.
- **Rollout por etapas**: base común → portada y acceso → paciente → odontólogo → administración.

## Direction contract

- **THESIS:** Cada pantalla es un afiche escolar de salud bucal: una consigna grande y una sola acción. Rechaza la clínica blanca con tarjetas y degradado azul.
- **OWN-WORLD:** Campo menta pleno, celeste, azul y tinta azul oscura; ilustración plana dibujada con la silueta y grosor de trazo del logo; superficies blancas sólidas; Gabarito en todo (autoalojada en `frontend/static/fonts/Gabarito-latin.woff2`, SIL OFL 1.1).
- **STORY:** El paciente entiende que puede pedir turno ahí mismo, elige día y hora e ingresa para confirmar.
- **FIRST VIEWPORT:** Encabezado blanco con el logo vectorial. «Decí aaa.» enorme a la izquierda, muela del logo sobre círculo celeste con cepillo a la derecha y franja blanca inferior con día, hora y «Pedir turno».
- **FORM:** Afiche escolar de salud bucal, posición 7 de la lista. `seed:4fbd30ff64ca6918`.

## Reglas de la base común

- Texto siempre sobre superficie sólida: sin degradados, transparencias ni desenfoque debajo de texto.
- Escalas cortas y cerradas de letra, espacio, radio y sombra. Ninguna tarjeta tiene texto o controles pegados al borde.
- En pantallas de trabajo el mundo está en color, letra y trazo. La ilustración queda para estados vacíos y errores.
- Contraste mínimo WCAG AA; objetivos táctiles de `44px`; foco siempre visible (`3px` sólido).

## Finish review y veredicto (Etapa de prototipos)

- **Estado**: **APROBADO** por el usuario para pasar a implementación por etapas (comenzando por Etapa 1: base común en `frontend/`).
- **Verificación ejecutada**: Playwright **Chromium** (`chromium-1228`) y **Firefox** en `1440px`, `390px` y `320px` sobre los 3 prototipos — `overflow: 0`, `pageErrors: 0`, fuente Gabarito cargada, menú móvil alineado al borde derecho y tabla móvil a `320px` sin solape entre chip de estado y acciones.
- **Limitación conocida**: WebKit local en CachyOS requiere librerías de Ubuntu 24.04 (`libicu74`, `libjpeg-turbo8`, `libwoff1`); se valida en CI (GitHub Actions) o contenedor Docker Playwright Noble.
