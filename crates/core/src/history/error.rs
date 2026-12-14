use rusqlite::ErrorCode;

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum HistoryError {
    #[error("el historial está en uso por otra instancia")]
    Busy,
    #[error("la base de datos del historial está dañada")]
    Corrupt,
    #[error(
        "el historial es de una versión más nueva ({found}; esta app admite hasta {supported})"
    )]
    NewerSchema { found: u32, supported: u32 },
    #[error("la conversación no existe")]
    NotFound,
    #[error("el título no es válido")]
    InvalidTitle,
    #[error("operación no válida sobre el historial")]
    InvalidTurn,
    #[error("error de SQLite: {0}")]
    Sqlite(String),
    #[error("error de entrada/salida: {0}")]
    Io(String),
}

impl From<rusqlite::Error> for HistoryError {
    fn from(error: rusqlite::Error) -> Self {
        match error {
            rusqlite::Error::QueryReturnedNoRows => Self::NotFound,
            rusqlite::Error::SqliteFailure(failure, _) => match failure.code {
                ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked => Self::Busy,
                ErrorCode::NotADatabase | ErrorCode::DatabaseCorrupt => Self::Corrupt,
                _ => Self::Sqlite(error.to_string()),
            },
            other => Self::Sqlite(other.to_string()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::ffi;

    fn failure(extended_code: i32) -> rusqlite::Error {
        rusqlite::Error::SqliteFailure(ffi::Error::new(extended_code), None)
    }

    #[test]
    fn error_desde_rusqlite_busy_y_corrupto() {
        let busy = HistoryError::from(failure(ffi::SQLITE_BUSY));
        let locked = HistoryError::from(failure(ffi::SQLITE_LOCKED));
        let not_a_db = HistoryError::from(failure(ffi::SQLITE_NOTADB));
        let corrupt = HistoryError::from(failure(ffi::SQLITE_CORRUPT));
        let no_rows = HistoryError::from(rusqlite::Error::QueryReturnedNoRows);

        assert_eq!(busy, HistoryError::Busy);
        assert_eq!(locked, HistoryError::Busy);
        assert_eq!(not_a_db, HistoryError::Corrupt);
        assert_eq!(corrupt, HistoryError::Corrupt);
        assert_eq!(no_rows, HistoryError::NotFound);
    }

    #[test]
    fn error_desde_rusqlite_otro_es_sqlite() {
        let error = HistoryError::from(failure(ffi::SQLITE_CONSTRAINT));

        assert!(matches!(error, HistoryError::Sqlite(_)));
    }
}
