# Arquitectura de Dental Clinic

**Qué existe hoy.** En `main@76785b4`, SvelteKit actúa como intermediario del navegador (BFF). Spring Boot concentra los casos de uso y la autorización. El backend es un monolito organizado por capas técnicas, no un conjunto de servicios independientes. MySQL 8.4 es el destino de las migraciones de producción.

| Si necesitás saber… | Consultá |
| --- | --- |
| Quién puede hacer qué hoy y qué se aprobó para después | [Producto](../product.md) y [reglas de negocio](../business-rules.md) |
| Dónde ubicar una regla y qué código reutilizar | [Responsabilidades y límites](module-boundaries.md) |
| Qué pasa si dos solicitudes compiten o se pierde una respuesta | [Consistencia de datos](data-consistency.md) |
| Cómo se determina la identidad y qué se puede exponer | [Modelo de seguridad](../security/security-model.md) |
| Cómo recibe el cliente una validación o un conflicto | [Errores de API](../api-errors.md) |

## Recorrido actual de una solicitud

```text
Navegador → SvelteKit (sesión, loaders y acciones) → API Spring Boot
                                                    ↓
                                  Seguridad → Controller + DTO
                                                    ↓
                                          Servicio transaccional
                                                    ↓
                                        Repositorio JPA → BD
```

El diagrama representa una escritura típica, no una transacción entre servidores. El BFF usa [apiFetch](../../frontend/src/lib/api.js) para comunicarse con el backend. Una acción de SvelteKit puede hacer más de una solicitud: cada una puede tener un resultado distinto.

### Ejemplo: registrar un paciente

1. La [acción de registro](../../frontend/src/routes/users/register/+page.server.js) prepara los datos y solo incluye el domicilio si recibió algún campo de dirección.
2. [AuthenticationController](../../backend/src/main/java/com/dh/dentalClinicMVC/authentication/AuthenticationController.java) valida el DTO. [AuthenticationService](../../backend/src/main/java/com/dh/dentalClinicMVC/authentication/AuthenticationService.java) restringe el alta pública a pacientes, controla duplicados y guarda dirección y paciente en una transacción.
3. El backend devuelve información de autenticación. El BFF redirige al login; la creación de la cuenta no equivale a una sesión iniciada en el navegador.
4. Un duplicado confirmado devuelve `409`. Una respuesta perdida, en cambio, no permite concluir que el alta falló.

Este recorrido corresponde al registro normal. El formulario pide domicilio completo; el contrato admite omitir el objeto. La [prueba de dirección parcial](../../backend/src/test/java/com/dh/dentalClinicMVC/authentication/AuthenticationRegistrationTest.java) usa valores vacíos y número cero, lo que no prueba que se pueda omitir cualquier campo de un objeto presente.

En E1, `POST /api/auth/register/demo` genera la identidad en el backend sin aceptar campos. El BFF crea la sesión con las mismas cookies httpOnly que en el login y entrega correo y contraseña una vez, sin JWT en la página. La contraseña no forma parte del perfil ni se guarda en la cookie.

## Dirección propuesta, no implementada

Mantener el monolito y separar responsabilidades por caso de uso al modificar cada flujo. No mover paquetes ni introducir dependencias para simular aislamiento. Una división nueva se justifica si evita una regla duplicada, permite proteger una operación completa o separa una integración sustituible.

Esta referencia describe código local, no certifica el despliegue, el aislamiento entre visitantes ni la aptitud para datos clínicos reales.
