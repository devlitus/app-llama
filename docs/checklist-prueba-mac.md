# Checklist de prueba en Mac

> **Estado: pendiente de ejecutar.** No hay un Mac de pruebas; macOS solo se compila en el build de los tags `v*` de `release.yml` (arquitecturas universales y firma ad hoc); la CI de PR y `main` corre solo en Windows (plan 041). Esta lista se ejecuta cuando haya un Mac disponible, antes de publicar una release.

## Datos de la prueba

- Modelo de Mac:
- Procesador (Apple Silicon / Intel):
- Versión de macOS (13.3 o posterior):
- Versión de la app (la del tag):
- Fecha y quién la ejecuta:

## Pasos

Marca la casilla solo si se cumple el resultado esperado. Anota cualquier desviación.

- [ ] **1. Descargar y verificar.** Descargar el `.dmg` y `SHA256SUMS.txt` de la release y ejecutar `shasum -a 256 -c SHA256SUMS.txt --ignore-missing`. *Esperado:* `OK` para el `.dmg`.
- [ ] **2. Instalar.** Montar el `.dmg` y arrastrar `app-llama` a Aplicaciones. *Esperado:* la app aparece en Aplicaciones.
- [ ] **3. Primer arranque.** Seguir la sección macOS de [instalacion-sin-firma.md](instalacion-sin-firma.md). *Esperado:* la app abre tras autorizarla.
- [ ] **4. Arquitecturas.** `lipo -archs /Applications/app-llama.app/Contents/MacOS/*`. *Esperado:* `x86_64 arm64`.
- [ ] **5. Firma.** `codesign -dv /Applications/app-llama.app`. *Esperado:* `Signature=adhoc` (release sin certificado) o `Authority=Developer ID Application` (release firmada).
- [ ] **6. Proceso nativo.** En Apple Silicon, Monitor de Actividad, columna Tipo. *Esperado:* "Apple", no "Intel".
- [ ] **7. Icono.** Ver el Dock y el Finder. *Esperado:* el icono de app-llama, no el icono por defecto de Tauri.
- [ ] **8. Versión.** En Finder, Obtener información sobre la app. *Esperado:* la versión coincide con la del tag y en Ajustes (apartado Acerca de) la app muestra `Versión X.Y.Z` igual a la del tag.
- [ ] **9. Fase 1 (llama.cpp).** Dejar que la app detecte el hardware y descargue llama.cpp. *Esperado:* detecta Metal en Apple Silicon, descarga la release correcta y el binario arranca sin aviso de Gatekeeper (atributo de cuarentena retirado).
- [ ] **10. Fase 2 (búsqueda).** Buscar un modelo pequeño (por ejemplo, menos de 1 GB). *Esperado:* aparecen resultados con sus ficheros GGUF.
- [ ] **11. Fase 3 (descarga).** Descargar el modelo, pausar y reanudar. *Esperado:* la descarga continúa desde donde quedó y termina.
- [ ] **12. Fase 4 (biblioteca).** Abrir la Biblioteca. *Esperado:* el modelo aparece con sus metadatos.
- [ ] **13. Fase 5 (servidor).** Iniciar el servidor con el modelo, comprobar `/health` y ejecutar `curl http://127.0.0.1:<puerto>/v1/models` (el puerto lo muestra la app). *Esperado:* `/health` responde OK y `/v1/models` lista el modelo.
- [ ] **14. Fase 6 (endpoint).** Con el servidor listo, ejecutar `curl http://127.0.0.1:<puerto>/v1/chat/completions -H "Content-Type: application/json" -d '{"messages":[{"role":"user","content":"Hola"}]}'`. *Esperado:* respuesta JSON con `choices[0].message.content` no vacío.
- [ ] **15. Cierre limpio.** Salir de la app y ejecutar `pgrep llama-server`. *Esperado:* no devuelve nada.
- [ ] **16. Desinstalar.** Borrar la app de Aplicaciones y el directorio de datos (ver abajo). *Esperado:* no queda nada.
- [ ] **17. Mac Intel.** Si hay uno disponible, repetir los pasos 3 a 6 en un Mac Intel. *Esperado:* los mismos resultados; en el paso 6 el Tipo es "Intel".

## Qué borrar en el paso 16

El identificador de la app es `io.github.devlitus.appllama`. En macOS, Tauri guarda los datos en un único directorio (el de datos y el local de la app coinciden):

```
~/Library/Application Support/io.github.devlitus.appllama
```

Contiene `runtime/` (llama.cpp gestionado), `settings.json`, `profiles.json`, `downloads.json`, `library.json` y sus copias `.bak` / `.tmp`, y `models/` (los modelos descargados). Si en Ajustes se eligió otra carpeta de modelos, hay que borrarla aparte.

Si se usó una versión anterior con chat, el directorio también puede contener `history.db`, `history.db-wal`, `history.db-shm` y sus copias `.bak`. La app actual ya no los usa; bórralos también.

El token de Hugging Face, si se guardó, está en el llavero (Acceso a Llaveros), con servicio `app-llama` y cuenta `huggingface-token`. Bórralo también para comprobar que no queda nada.
