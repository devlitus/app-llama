//! Petición de alta de una unidad de descarga.
use crate::hf::{DownloadRequest, GgufPart, RepoId, is_valid_revision};

use super::error::DownloadError;

const SHA256_LEN: usize = 32;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PartRequest {
    pub relative_path: String,
    pub size: u64,
    pub sha256: Option<String>,
}

/// Solo se construye con `UnitRequest::new`, así `enqueue` nunca recibe una
/// petición sin validar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnitRequest {
    repo: RepoId,
    revision: String,
    parts: Vec<PartRequest>,
}

impl UnitRequest {
    /// Valida todo lo que luego formará rutas, URLs y comparaciones de hash.
    pub fn new(
        repo: RepoId,
        revision: String,
        parts: Vec<PartRequest>,
    ) -> Result<Self, DownloadError> {
        if !is_valid_revision(&revision) {
            return Err(DownloadError::InvalidRequest("revisión no válida"));
        }
        parts.iter().try_for_each(validate_part)?;
        Ok(UnitRequest {
            repo,
            revision,
            parts,
        })
    }

    pub fn repo(&self) -> &RepoId {
        &self.repo
    }

    pub fn revision(&self) -> &str {
        &self.revision
    }

    pub fn parts(&self) -> &[PartRequest] {
        &self.parts
    }
}

impl TryFrom<DownloadRequest> for UnitRequest {
    type Error = DownloadError;

    /// La petición viene de la UI: se parsea el repositorio y el resto lo
    /// valida `UnitRequest::new`.
    fn try_from(request: DownloadRequest) -> Result<Self, Self::Error> {
        let repo = RepoId::parse(&request.repo_id)
            .map_err(|_| DownloadError::InvalidRequest("repositorio no válido"))?;
        let parts = request.parts.into_iter().map(PartRequest::from).collect();
        UnitRequest::new(repo, request.revision, parts)
    }
}

impl From<GgufPart> for PartRequest {
    fn from(part: GgufPart) -> Self {
        PartRequest {
            relative_path: part.path,
            size: part.size,
            sha256: part.sha256,
        }
    }
}

fn validate_part(part: &PartRequest) -> Result<(), DownloadError> {
    if part.size == 0 {
        return Err(DownloadError::InvalidRequest("tamaño de parte no válido"));
    }
    if part.sha256.as_deref().is_some_and(|sha| !is_sha256(sha)) {
        return Err(DownloadError::InvalidRequest("sha256 no válido"));
    }
    Ok(())
}

fn is_sha256(hex_digest: &str) -> bool {
    let mut digest = [0u8; SHA256_LEN];
    hex::decode_to_slice(hex_digest, &mut digest).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    const SHA_A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    fn part(path: &str, size: u64, sha256: Option<&str>) -> GgufPart {
        GgufPart {
            path: path.to_owned(),
            size,
            sha256: sha256.map(str::to_owned),
        }
    }

    fn request(parts: Vec<GgufPart>) -> DownloadRequest {
        DownloadRequest {
            repo_id: "a/b".to_owned(),
            revision: "main".to_owned(),
            parts,
        }
    }

    fn single(size: u64, sha256: Option<&str>) -> DownloadRequest {
        request(vec![part("m.gguf", size, sha256)])
    }

    fn assert_invalid(request: DownloadRequest, message: &str) {
        assert!(
            matches!(
                UnitRequest::try_from(request),
                Err(DownloadError::InvalidRequest(found)) if found == message
            ),
            "se esperaba InvalidRequest({message:?})"
        );
    }

    fn part_request(path: &str, size: u64, sha256: Option<&str>) -> PartRequest {
        PartRequest::from(part(path, size, sha256))
    }

    fn new_unit(revision: &str, parts: Vec<PartRequest>) -> Result<UnitRequest, DownloadError> {
        let repo = RepoId::parse("a/b").unwrap();
        UnitRequest::new(repo, revision.to_owned(), parts)
    }

    #[test]
    fn unit_request_valido() {
        let unit = UnitRequest::try_from(request(vec![
            part("m-00001-of-00002.gguf", 10, Some(SHA_A)),
            part("m-00002-of-00002.gguf", 20, Some(SHA_A)),
        ]))
        .unwrap();
        assert_eq!(unit.repo().as_str(), "a/b");
        assert_eq!(unit.revision(), "main");
        let paths: Vec<&str> = unit
            .parts()
            .iter()
            .map(|p| p.relative_path.as_str())
            .collect();
        assert_eq!(paths, ["m-00001-of-00002.gguf", "m-00002-of-00002.gguf"]);
        assert_eq!(unit.parts()[1].size, 20);
        assert_eq!(unit.parts()[0].sha256.as_deref(), Some(SHA_A));
    }

    #[test]
    fn unit_request_repo_invalido() {
        let mut bad = single(10, None);
        bad.repo_id = "bad id".to_owned();
        assert_invalid(bad, "repositorio no válido");
    }

    #[test]
    fn unit_request_revision_invalida() {
        let mut bad = single(10, None);
        bad.revision = "../x".to_owned();
        assert_invalid(bad, "revisión no válida");
    }

    #[test]
    fn unit_request_sha_laxo() {
        for sha in [
            "+f".repeat(32),
            "a".repeat(62),
            "a".repeat(63),
            "a".repeat(65),
            "a".repeat(66),
        ] {
            assert_invalid(single(10, Some(&sha)), "sha256 no válido");
        }
    }

    #[test]
    fn unit_request_sha_mayusculas_valido() {
        let sha = "A".repeat(64);
        assert!(UnitRequest::try_from(single(10, Some(&sha))).is_ok());
    }

    #[test]
    fn unit_request_tamano_cero() {
        assert_invalid(single(0, None), "tamaño de parte no válido");
    }

    #[test]
    fn unit_request_new_valido() {
        let parts = vec![
            part_request("m-00001-of-00002.gguf", 10, Some(SHA_A)),
            part_request("m-00002-of-00002.gguf", 20, None),
        ];
        let unit = new_unit("main", parts.clone()).unwrap();
        assert_eq!(unit.repo().as_str(), "a/b");
        assert_eq!(unit.revision(), "main");
        assert_eq!(unit.parts(), parts.as_slice());
    }

    #[test]
    fn unit_request_new_revision_invalida() {
        let result = new_unit("../x", vec![part_request("m.gguf", 10, None)]);
        assert!(matches!(
            result,
            Err(DownloadError::InvalidRequest("revisión no válida"))
        ));
    }

    #[test]
    fn unit_request_new_tamano_cero() {
        let result = new_unit("main", vec![part_request("m.gguf", 0, None)]);
        assert!(matches!(
            result,
            Err(DownloadError::InvalidRequest("tamaño de parte no válido"))
        ));
    }

    #[test]
    fn unit_request_new_sha_invalido() {
        let sha = "a".repeat(63);
        let result = new_unit("main", vec![part_request("m.gguf", 10, Some(&sha))]);
        assert!(matches!(
            result,
            Err(DownloadError::InvalidRequest("sha256 no válido"))
        ));
    }
}
