# Copias de seguridad de Realtime Database

El workflow `.github/workflows/backup-rtdb.yml` exporta la base de datos una vez por semana (domingos 04:00 UTC) y guarda el resultado **cifrado** en esta carpeta:

- `rtdb/ultimo.enc.json` y `rtdb/ultimo.sha256`: última copia y su hash SHA-256.
- `rtdb/mensual/AAAA-MM.enc.json` y su `.sha256`: una copia por mes, para no inflar el historial de Git con un commit semanal grande.

El cifrado es AES-256-GCM con clave derivada por scrypt (`scripts/cifrado.mjs`), con sal e IV aleatorios en cada copia. El JSON en claro **nunca se escribe en disco**.

El export usa Firebase Admin SDK con la cuenta de servicio de los secrets del repositorio (`FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_DATABASE_URL`, `BACKUP_PASSPHRASE`). Se excluye deliberadamente el nodo `sharedVideos`: contenía vídeos en base64 y ya se eliminó; incluirlo superaría el límite de 100 MB por archivo de Git.

Para verificar una copia:

```bash
BACKUP_PASSPHRASE=... node scripts/backup-rtdb.mjs verificar backups/rtdb/ultimo.enc.json
```

El workflow `limpieza-rtdb.yml` ejecuta a diario `scripts/limpiar-rtdb.mjs ejecutar`, que borra `sharedVideos` si reaparece y quita los campos `dataUrl`/`audio`/`downloadURL` de las notas con más de 30 días. RTDB conserva siempre los metadatos de texto. Para ver qué haría sin escribir:

```bash
FIREBASE_SERVICE_ACCOUNT=... FIREBASE_DATABASE_URL=... node scripts/limpiar-rtdb.mjs plan
```
