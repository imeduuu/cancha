# Actualizaciones de dependencias (Dependabot)

Dependabot revisa cada lunes las dependencias y abre pull requests a `main`. La configuración está en [`.github/dependabot.yml`](../.github/dependabot.yml). Dependabot nunca hace merge: cada PR lo revisa y lo acepta una persona.

## Qué PR llegan

| PR | Contenido | Prefijo del commit |
| --- | --- | --- |
| `minor-and-patch` | Todas las versiones menores y parches de npm (raíz y los cuatro workspaces, un solo `package-lock.json`), salvo los tres grupos siguientes. | `build(deps)` / `build(deps-dev)` |
| `graphql-stack` | `graphql`, `@nestjs/graphql`, `@nestjs/apollo` y `@apollo/server`, con cualquier tipo de cambio, también mayor. | `build(deps)` |
| `mongodb-memory-server` | `mongodb-memory-server-core`, con cualquier tipo de cambio. | `build(deps-dev)` |
| `vitest` | `vitest` y `@vitest/*` (hoy `@vitest/coverage-v8`), con cualquier tipo de cambio. | `build(deps-dev)` |
| Uno por paquete | Cada versión mayor de npm que no esté en los grupos anteriores. | `build(deps)` / `build(deps-dev)` |
| `github-actions` | Las acciones de `.github/workflows/` y de `.github/actions/playwright-chromium/`. | `ci(deps)` |

### Por qué hay dependencias agrupadas aparte

Están fijadas a una versión exacta a propósito. No se ignoran, para enterarse de sus versiones nuevas y de sus avisos de seguridad, pero se revisan juntas:

- **Pila de GraphQL.** Nest, Apollo y el esquema deben usar la misma instancia de `graphql`; si no, fallan los `instanceof` (escalar `JSON`, `GraphQLError`). La web tiene `graphql` como dependencia de desarrollo en la misma versión exacta que la API: `operations.test.ts` valida con ella las operaciones de la web contra `apps/api/schema.graphql`. Subir uno de estos paquetes sin los demás rompe la API o las pruebas.
- **mongodb-memory-server.** Arranca el replica set en memoria de las pruebas de la API y del e2e con sesión. La versión del binario de `mongod` no la cambia Dependabot: está en `config.mongodbMemoryServer.version` de `apps/api/package.json` y debe coincidir con el tag de `docker-compose.yml` (se cambian juntas, a mano). Una versión nueva del paquete puede cambiar cómo descarga o guarda en caché el binario en el CI.
- **Vitest.** `@vitest/coverage-v8` (cobertura de `packages/core`) está fijada exacta y exige como *peer* la misma versión de `vitest`: si sube una sin la otra, `npm ci` o `test:coverage` fallan.

## Cómo revisar un PR

1. **CI en verde.** El PR dispara el CI completo (`pull_request` a `main`): lint, build, `npm test`, e2e en Chromium y e2e con sesión. No se acepta con un job en rojo ni con uno omitido. Si falla, lee el log (`gh run view <id> --log-failed`) y decide si el cambio necesita ajustes en el código o si conviene cerrar el PR.
2. **CHANGELOG o notas de versión de cada paquete.** Dependabot enlaza las *release notes* y los commits en la descripción del PR; si no aparecen, búscalos en el repositorio del paquete (`CHANGELOG.md` o *Releases*). Busca:
   - cambios incompatibles, deprecaciones y requisitos nuevos (versión de Node; el proyecto usa Node 22);
   - cambios de comportamiento que las pruebas podrían no cubrir (por ejemplo, valores por defecto de seguridad, cookies o CORS en paquetes de la API);
   - avisos de seguridad que justifiquen aceptar el PR antes.
3. **Según el tipo de PR:**
   - `minor-and-patch`: revisa en el diff de `package-lock.json` que no aparezcan paquetes inesperados. Si un solo paquete rompe el CI, comenta en el PR `@dependabot ignore <paquete> minor version` (o `patch version`) y Dependabot rehace el grupo sin esa versión; `@dependabot unignore <paquete>` lo revierte.
   - Versión mayor: lee la guía de migración del paquete. Si exige cambios de código, hazlos en el mismo PR o en uno nuevo, siguiendo `CLAUDE.md`.
   - `graphql-stack`: comprueba que las cuatro sigan exactas y que `graphql` tenga la misma versión en `apps/api/package.json` y `apps/web/package.json`. Si cambia el esquema generado, regenera `apps/api/schema.graphql` (`UPDATE_GRAPHQL_SCHEMA=1 npm test -w @cancha/api -- src/graphql/schema-snapshot.e2e.test.ts`) y vuelve a correr `operations.test.ts`. Actualiza las versiones citadas en `CLAUDE.md` («GraphQL → Stack»).
   - `mongodb-memory-server`: confirma que el CI siga usando la caché del binario y que el e2e con sesión arranque. Si quieres cambiar también la versión de `mongod`, cámbiala a mano junto con `docker-compose.yml` en otro PR.
   - `vitest`: comprueba que `@vitest/coverage-v8` quede exacta y en la misma versión que `vitest`, y que el paso «Cobertura de core» del CI pase. Si un cambio de Vitest altera cómo se mide la cobertura, vuelve a medir y ajusta los umbrales de `packages/core/vitest.config.ts` (y la tabla del README) a conciencia.
   - `github-actions`: revisa las notas de la versión mayor de cada acción (entradas renombradas, versión de Node del runner). La caché de Playwright y del binario de `mongod` dependen de `actions/cache`.
4. **Probar en local si hace falta.** Con el PR descargado: `npm ci`, `npm run lint`, `npm run build` y `npm test`. Para la web, también `CI=true npm run test:e2e -w @cancha/web -- --project=chromium-desktop --project=chromium-mobile`.
5. **Merge.** Acepta el PR en `main`. Las dependencias llegan a producción con la siguiente publicación a `production` (ver «Ramas y publicación manual» en el README), que vuelve a pasar por el CI antes de que Render despliegue.

## Fuera de Dependabot

- La versión del binario de `mongod` y la imagen de MongoDB de `docker-compose.yml`.
- La imagen base de `apps/api/Dockerfile` (`node:22.x-bookworm-slim`).
- La versión de Node del CI (`NODE_VERSION`) y `engines` del `package.json`.

Se actualizan a mano.
