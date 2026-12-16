//! Identificador de repositorio y construcción de URLs de la API de Hugging Face.
use reqwest::Url;
use serde::Deserialize;

use super::error::HfError;

/// Revisión por defecto de los repositorios, usada en el árbol y en las descargas.
pub const DEFAULT_REVISION: &str = "main";
const COMMIT_SHA_LEN: usize = 40;
const MAX_SEGMENT_LEN: usize = 96;
const SEARCH_EXPANDS: [&str; 6] = [
    "downloads",
    "likes",
    "gated",
    "lastModified",
    "pipeline_tag",
    "gguf",
];
const MODEL_INFO_EXPANDS: [&str; 12] = [
    "gguf",
    "sha",
    "gated",
    "downloads",
    "likes",
    "lastModified",
    "cardData",
    "baseModels",
    "author",
    "pipeline_tag",
    "tags",
    "safetensors",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RepoId(String);

impl RepoId {
    /// Equivale a `^[A-Za-z0-9][A-Za-z0-9._-]{0,95}/[A-Za-z0-9][A-Za-z0-9._-]{0,95}$`
    /// sin `..`, para que el id nunca altere la ruta ni la query de la URL.
    pub fn parse(raw: &str) -> Result<RepoId, HfError> {
        let valid = raw
            .split_once('/')
            .is_some_and(|(owner, name)| is_valid_segment(owner) && is_valid_segment(name));
        if valid && !raw.contains("..") {
            Ok(RepoId(raw.to_owned()))
        } else {
            Err(HfError::InvalidRepoId)
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// `"main"` o un commit completo (40 hex en minúsculas): nunca altera la ruta
/// de la URL ni apunta a una rama móvil arbitraria.
pub fn is_valid_revision(revision: &str) -> bool {
    revision == DEFAULT_REVISION
        || (revision.len() == COMMIT_SHA_LEN
            && revision
                .bytes()
                .all(|byte| byte.is_ascii_digit() || matches!(byte, b'a'..=b'f')))
}

fn is_valid_segment(segment: &str) -> bool {
    let mut chars = segment.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphanumeric())
        && segment.len() <= MAX_SEGMENT_LEN
        && chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SortBy {
    Downloads,
    Likes,
}

impl SortBy {
    fn as_param(self) -> &'static str {
        match self {
            SortBy::Downloads => "downloads",
            SortBy::Likes => "likes",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchParams {
    pub query: String,
    pub sort: SortBy,
    pub limit: u32,
}

/// No lleva `pipeline_tag`: HF combina varias tareas con Y, y los multimodales
/// (`image-text-to-text`) desaparecerían. El filtro de tarea va en el core.
pub fn search_url(base: &Url, params: &SearchParams) -> Url {
    let mut pairs = Vec::new();
    let query = params.query.trim();
    if !query.is_empty() {
        pairs.push(format!("search={}", percent_encode(query)));
    }
    pairs.push("filter=gguf".to_owned());
    pairs.push(format!("sort={}", params.sort.as_param()));
    pairs.push("direction=-1".to_owned());
    pairs.push(format!("limit={}", params.limit));
    pairs.extend(expand_pairs(&SEARCH_EXPANDS));
    endpoint(base, &["api", "models"], &pairs.join("&"))
}

pub fn whoami_url(base: &Url) -> Url {
    endpoint(base, &["api", "whoami-v2"], "")
}

pub fn model_info_url(base: &Url, repo: &RepoId) -> Url {
    let query = expand_pairs(&MODEL_INFO_EXPANDS).join("&");
    endpoint(base, &["api", "models", repo.as_str()], &query)
}

pub fn tree_url(base: &Url, repo: &RepoId, revision: &str) -> Url {
    endpoint(
        base,
        &["api", "models", repo.as_str(), "tree", revision],
        "recursive=true",
    )
}

/// URL de descarga de `path` en la `revision` del repositorio. Cada segmento
/// de `path` se codifica por separado y la `/` entre ellos se conserva.
/// Devuelve `None` si la revisión no es válida o algún segmento de `path` es
/// vacío, `.`, `..` o lleva caracteres de control: `Url` los descartaría o
/// reinterpretaría en silencio.
pub fn resolve_url(base: &Url, repo: &RepoId, revision: &str, path: &str) -> Option<Url> {
    is_valid_file_ref(revision, path)
        .then(|| endpoint(base, &[repo.as_str(), "resolve", revision, path], ""))
}

/// URL de un fichero sin procesar (`/{repo}/raw/{rev}/{path}`), con la misma
/// validación de revisión y segmentos que `resolve_url`.
pub fn raw_url(base: &Url, repo: &RepoId, revision: &str, path: &str) -> Option<Url> {
    is_valid_file_ref(revision, path)
        .then(|| endpoint(base, &[repo.as_str(), "raw", revision, path], ""))
}

/// Página pública del repositorio en el sitio web, sin query.
pub fn model_page_url(base: &Url, repo: &RepoId) -> Url {
    endpoint(base, &[repo.as_str()], "")
}

fn is_valid_file_ref(revision: &str, path: &str) -> bool {
    is_valid_revision(revision) && path.split('/').all(is_plain_segment)
}

fn is_plain_segment(segment: &str) -> bool {
    !matches!(segment, "" | "." | "..") && !segment.chars().any(|c| c.is_ascii_control())
}

/// Extrae la URL con `rel="next"` y la descarta si no comparte esquema, host y
/// puerto con `base` o si lleva credenciales, para no enviar nunca el token a
/// otro destino.
pub fn parse_next_link(header: &str, base: &Url) -> Option<Url> {
    header
        .split(',')
        .filter_map(next_target)
        .filter_map(|target| Url::parse(target).ok())
        .find(|url| is_trusted_target(url, base))
}

fn next_target(link: &str) -> Option<&str> {
    let (target, params) = link.trim().strip_prefix('<')?.split_once('>')?;
    params
        .split(';')
        .map(|param| param.trim().replace('"', ""))
        .any(|param| param.eq_ignore_ascii_case("rel=next"))
        .then_some(target)
}

/// Un destino es de confianza si comparte origen con `base` y no lleva
/// credenciales incrustadas.
pub(crate) fn is_trusted_target(url: &Url, base: &Url) -> bool {
    same_origin(url, base) && url.username().is_empty() && url.password().is_none()
}

fn same_origin(a: &Url, b: &Url) -> bool {
    a.scheme() == b.scheme()
        && a.host_str() == b.host_str()
        && a.port_or_known_default() == b.port_or_known_default()
}

fn expand_pairs(fields: &[&str]) -> Vec<String> {
    fields
        .iter()
        .map(|field| format!("expand[]={field}"))
        .collect()
}

/// Los segmentos se añaden uno a uno, así el `/` del repo id no se codifica
/// como parte de un único segmento. `base` es siempre `http(s)`, que admite
/// segmentos de ruta.
fn endpoint(base: &Url, segments: &[&str], query: &str) -> Url {
    let mut url = base.clone();
    if let Ok(mut path) = url.path_segments_mut() {
        path.pop_if_empty();
        for segment in segments.iter().flat_map(|s| s.split('/')) {
            path.push(segment);
        }
    }
    url.set_query((!query.is_empty()).then_some(query));
    url
}

fn percent_encode(text: &str) -> String {
    text.bytes().fold(String::new(), |mut out, byte| {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
        out
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const HF: &str = "https://huggingface.co";

    fn base() -> Url {
        Url::parse(HF).unwrap()
    }

    fn repo(raw: &str) -> RepoId {
        RepoId::parse(raw).unwrap()
    }

    fn params(query: &str, sort: SortBy, limit: u32) -> SearchParams {
        SearchParams {
            query: query.to_owned(),
            sort,
            limit,
        }
    }

    fn assert_invalid(raw: &str) {
        assert!(matches!(RepoId::parse(raw), Err(HfError::InvalidRepoId)));
    }

    #[test]
    fn repo_id_valid() {
        assert!(RepoId::parse("unsloth/Qwen3.8-27B-GGUF").is_ok());
    }

    #[test]
    fn repo_id_missing_owner() {
        assert_invalid("Qwen3-8B");
    }

    #[test]
    fn repo_id_three_segments() {
        assert_invalid("a/b/c");
    }

    #[test]
    fn repo_id_dotdot() {
        assert_invalid("a/..");
        assert_invalid("a/b..c");
    }

    #[test]
    fn repo_id_query_injection() {
        assert_invalid("a/b?x=1");
    }

    #[test]
    fn repo_id_empty() {
        assert_invalid("");
    }

    #[test]
    fn repo_id_rejects_edges() {
        assert_invalid("/b");
        assert_invalid("a/");
        assert_invalid("-a/b");
        assert_invalid("a/.b");
        assert_invalid("a/b c");
        assert_invalid("a/bé");
        assert_invalid(&format!("{}/b", "a".repeat(97)));
        assert_invalid(&format!("a/{}", "b".repeat(97)));
    }

    #[test]
    fn repo_id_accepts_length_limit() {
        assert!(RepoId::parse(&format!("{}/{}", "a".repeat(96), "b".repeat(96))).is_ok());
    }

    #[test]
    fn repo_id_as_str_roundtrip() {
        let id = RepoId::parse("unsloth/Qwen3.8-27B-GGUF").unwrap();
        assert_eq!(id.as_str(), "unsloth/Qwen3.8-27B-GGUF");
    }

    #[test]
    fn search_url_sort_downloads() {
        let url = search_url(&base(), &params("qwen", SortBy::Downloads, 20));
        let text = url.as_str();
        assert!(text.starts_with("https://huggingface.co/api/models?"));
        for expected in [
            "search=qwen",
            "filter=gguf",
            "sort=downloads",
            "direction=-1",
            "limit=20",
            "expand[]=downloads",
            "expand[]=likes",
            "expand[]=gated",
            "expand[]=lastModified",
            "expand[]=pipeline_tag",
            "expand[]=gguf",
        ] {
            assert!(text.contains(expected), "falta {expected} en {text}");
        }
        assert_eq!(text.matches("expand[]=").count(), 6);
    }

    #[test]
    fn search_url_sort_likes() {
        let url = search_url(&base(), &params("qwen", SortBy::Likes, 20));
        assert!(url.as_str().contains("sort=likes"));
    }

    #[test]
    fn search_url_encodes_query() {
        let url = search_url(&base(), &params("llama 3&x", SortBy::Downloads, 20));
        let text = url.as_str();
        assert!(text.contains("search=llama+3%26x") || text.contains("search=llama%203%26x"));
        assert!(!text.contains("&x"));
    }

    #[test]
    fn search_url_blank_query_omits_search() {
        let url = search_url(&base(), &params("  ", SortBy::Downloads, 20));
        assert!(!url.as_str().contains("search="));
    }

    #[test]
    fn search_url_keeps_base_path_and_port() {
        let base = Url::parse("http://127.0.0.1:8080/").unwrap();
        let url = search_url(&base, &params("q", SortBy::Downloads, 5));
        assert!(
            url.as_str()
                .starts_with("http://127.0.0.1:8080/api/models?")
        );
    }

    #[test]
    fn whoami_url_has_no_query() {
        let url = whoami_url(&base());
        assert_eq!(url.path(), "/api/whoami-v2");
        assert_eq!(url.query(), None);
    }

    const COMMIT: &str = "9217f5db79a29953eb74d5343926648285ec7e67";

    #[test]
    fn tree_url_recursive() {
        let url = tree_url(&base(), &repo("a/b"), DEFAULT_REVISION);
        assert!(
            url.as_str()
                .ends_with("/api/models/a/b/tree/main?recursive=true")
        );
    }

    #[test]
    fn tree_url_con_revision() {
        let url = tree_url(&base(), &repo("a/b"), COMMIT);
        assert!(
            url.as_str()
                .ends_with(&format!("/tree/{COMMIT}?recursive=true"))
        );
    }

    #[test]
    fn model_info_url_pide_sha() {
        let url = model_info_url(&base(), &repo("a/b"));
        assert!(url.as_str().contains("expand[]=sha"));
    }

    #[test]
    fn revision_valida() {
        assert!(is_valid_revision("main"));
        assert!(is_valid_revision(COMMIT));
    }

    #[test]
    fn revision_invalida() {
        let with_g = format!("{}G", &COMMIT[..39]);
        let uppercase = COMMIT.to_uppercase();
        let too_long = format!("{COMMIT}a");
        for revision in [
            "",
            "Main",
            &COMMIT[..39],
            with_g.as_str(),
            uppercase.as_str(),
            too_long.as_str(),
            "../main",
            "main/x",
        ] {
            assert!(!is_valid_revision(revision), "{revision:?}");
        }
    }

    #[test]
    fn model_info_url_expands_ficha() {
        let url = model_info_url(&base(), &repo("a/b"));
        for expand in [
            "baseModels",
            "author",
            "pipeline_tag",
            "tags",
            "safetensors",
        ] {
            assert!(
                url.as_str().contains(&format!("expand[]={expand}")),
                "{expand}"
            );
        }
    }

    #[test]
    fn model_info_url_expands() {
        let url = model_info_url(&base(), &repo("a/b"));
        let text = url.as_str();
        assert!(text.contains("/api/models/a/b?"));
        assert!(text.contains("expand[]=gguf"));
        assert!(text.contains("expand[]=gated"));
    }

    #[test]
    fn sort_by_deserializes_lowercase() {
        let sort: SortBy = serde_json::from_str("\"likes\"").unwrap();
        assert_eq!(sort, SortBy::Likes);
    }

    #[test]
    fn parse_next_link_simple() {
        let header = r#"<https://huggingface.co/api/models?cursor=abc>; rel="next""#;
        let next = parse_next_link(header, &base()).unwrap();
        assert_eq!(next.query(), Some("cursor=abc"));
    }

    #[test]
    fn parse_next_link_multiple_rels() {
        let header = r#"<https://huggingface.co/api/models?cursor=p>; rel="prev", <https://huggingface.co/api/models?cursor=n>; rel="next""#;
        let next = parse_next_link(header, &base()).unwrap();
        assert_eq!(next.query(), Some("cursor=n"));
    }

    #[test]
    fn parse_next_link_absent() {
        let header = r#"<https://huggingface.co/api/models?cursor=p>; rel="prev""#;
        assert_eq!(parse_next_link(header, &base()), None);
    }

    #[test]
    fn parse_next_link_other_host_ignored() {
        let header = r#"<https://evil.example/api>; rel="next""#;
        assert_eq!(parse_next_link(header, &base()), None);
    }

    #[test]
    fn parse_next_link_other_scheme_ignored() {
        let header = r#"<http://huggingface.co/api/models?cursor=abc>; rel="next""#;
        assert_eq!(parse_next_link(header, &base()), None);
    }

    #[test]
    fn parse_next_link_other_port_ignored() {
        let header = r#"<https://huggingface.co:8443/api?cursor=abc>; rel="next""#;
        assert_eq!(parse_next_link(header, &base()), None);
    }

    #[test]
    fn parse_next_link_with_credentials_ignored() {
        let header = r#"<https://user:pass@huggingface.co/api/models?cursor=abc>; rel="next""#;
        assert_eq!(parse_next_link(header, &base()), None);
        let header = r#"<https://user@huggingface.co/api/models?cursor=abc>; rel="next""#;
        assert_eq!(parse_next_link(header, &base()), None);
    }

    #[test]
    fn parse_next_link_malformed() {
        assert_eq!(parse_next_link("garbage", &base()), None);
        assert_eq!(parse_next_link("<not a url>; rel=\"next\"", &base()), None);
    }

    #[test]
    fn resolve_url_codifica() {
        let url =
            resolve_url(&base(), &repo("a/b"), "main", "sub dir/m#1?.gguf").expect("URL válida");
        assert_eq!(url.path(), "/a/b/resolve/main/sub%20dir/m%231%3F.gguf");
        assert_eq!(url.query(), None);
    }

    #[test]
    fn resolve_url_conserva_puerto() {
        let base = Url::parse("http://127.0.0.1:8080/").unwrap();
        let url = resolve_url(&base, &repo("a/b"), "main", "m.gguf").expect("URL válida");
        assert!(
            url.as_str()
                .starts_with("http://127.0.0.1:8080/a/b/resolve/")
        );
    }

    fn resolves(revision: &str, path: &str) -> bool {
        resolve_url(&base(), &repo("a/b"), revision, path).is_some()
    }

    #[test]
    fn resolve_url_rechaza_revision_invalida() {
        assert!(!resolves("../x", "m.gguf"));
    }

    #[test]
    fn resolve_url_rechaza_segmentos_de_punto() {
        for path in ["a/../m.gguf", "./m.gguf", "a/./m.gguf"] {
            assert!(!resolves("main", path), "{path:?}");
        }
    }

    #[test]
    fn resolve_url_rechaza_segmento_vacio() {
        for path in ["a//m.gguf", "m.gguf/"] {
            assert!(!resolves("main", path), "{path:?}");
        }
    }

    #[test]
    fn resolve_url_rechaza_controles() {
        for path in ["m\t.gguf", "m\n.gguf", "m\r.gguf"] {
            assert!(!resolves("main", path), "{path:?}");
        }
    }

    #[test]
    fn search_url_sin_pipeline_tag() {
        let url = search_url(&base(), &params("qwen", SortBy::Downloads, 20));
        let text = url.as_str();
        assert!(text.contains("filter=gguf"));
        assert!(text.contains("expand[]=pipeline_tag"));
        assert!(!text.contains("pipeline_tag="));
    }

    #[test]
    fn search_url_vacia_sin_pipeline_tag() {
        let url = search_url(&base(), &params("  ", SortBy::Downloads, 20));
        let text = url.as_str();
        assert!(text.contains("filter=gguf"));
        assert!(!text.contains("search="));
        assert!(!text.contains("pipeline_tag="));
    }

    #[test]
    fn model_page_url_hf() {
        let url = model_page_url(&base(), &repo("Qwen/Qwen3.8-27B"));
        assert_eq!(url.as_str(), "https://huggingface.co/Qwen/Qwen3.8-27B");
        assert_eq!(url.query(), None);
    }

    #[test]
    fn model_page_url_conserva_puerto() {
        let base = Url::parse("http://127.0.0.1:8080/").unwrap();
        let url = model_page_url(&base, &repo("a/b"));
        assert!(url.as_str().starts_with("http://127.0.0.1:8080/a/b"));
    }

    #[test]
    fn raw_url_readme() {
        let url = raw_url(&base(), &repo("a/b"), "main", "README.md").expect("URL válida");
        assert_eq!(url.path(), "/a/b/raw/main/README.md");
        assert_eq!(url.query(), None);
    }

    #[test]
    fn raw_url_con_commit() {
        let url = raw_url(&base(), &repo("a/b"), COMMIT, "config.json").expect("URL válida");
        assert_eq!(url.path(), format!("/a/b/raw/{COMMIT}/config.json"));
    }

    #[test]
    fn raw_url_rechaza_revision_invalida() {
        assert!(raw_url(&base(), &repo("a/b"), "../x", "config.json").is_none());
    }

    #[test]
    fn raw_url_rechaza_segmentos() {
        for path in ["a/../x.json", "a//x", "x\n"] {
            assert!(
                raw_url(&base(), &repo("a/b"), "main", path).is_none(),
                "{path:?}"
            );
        }
    }
}
