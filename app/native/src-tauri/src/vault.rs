//! Vaults as real folders, for app/web/src/native-file-system.ts. Every vault is a folder in one place:
//! the app's Documents folder on a phone, which the Files app shows too. The page names a vault and a
//! path in it; a path that would leave the vault, or goes through a link, is refused here, whatever
//! the page asks.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use percent_encoding::percent_decode_str;
use serde::Serialize;
use tauri::{
    ipc::{InvokeBody, Request, Response},
    AppHandle, Manager, Runtime,
};

#[derive(Debug, Serialize)]
pub struct VaultError {
    /// `NotFound`, `Exists`, `Path` (refused), or `Other`.
    kind: &'static str,
    message: String,
}

type Result<T> = std::result::Result<T, VaultError>;

impl From<io::Error> for VaultError {
    fn from(error: io::Error) -> Self {
        let kind = match error.kind() {
            io::ErrorKind::NotFound => "NotFound",
            io::ErrorKind::AlreadyExists => "Exists",
            _ => "Other",
        };
        Self { kind, message: error.to_string() }
    }
}

fn refused(path: &str) -> VaultError {
    VaultError { kind: "Path", message: format!("“{path}” is not a path in a vault") }
}

fn exists(path: &str) -> VaultError {
    VaultError { kind: "Exists", message: format!("“{path}” already exists") }
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Entry {
    path: String,
    /// `File` or `Folder`, as core-vault names them.
    kind: &'static str,
}

/// What a file being written is called until it is whole.
const PART: &str = ".oi-part";

/// The folder that holds the vaults.
struct Place(PathBuf);

impl Place {
    fn of<R: Runtime>(app: &AppHandle<R>) -> Result<Self> {
        // a test keeps its vaults apart from yours
        #[cfg(debug_assertions)]
        if let Some(root) = std::env::var_os("OI_TEST_ROOT") {
            return Ok(Self(root.into()));
        }
        let folder = if cfg!(mobile) { app.path().document_dir() } else { app.path().app_local_data_dir().map(|path| path.join("Vault")) };
        let folder = folder.map_err(|error| VaultError { kind: "Other", message: error.to_string() })?;
        fs::create_dir_all(&folder)?;
        Ok(Self(folder))
    }

    /// A path in a vault as a path on the disk; `""` is the vault itself.
    fn resolve(&self, vault: &str, path: &str) -> Result<PathBuf> {
        if vault.starts_with('.') {
            return Err(refused(vault));
        }
        let mut full = self.0.clone();
        for part in std::iter::once(vault).chain(path.split('/').filter(|_| !path.is_empty())) {
            let plain = !part.is_empty() && part != "." && part != ".." && !part.contains(['/', '\\', '\0']) && !(cfg!(windows) && part.contains(':'));
            if !plain {
                return Err(refused(path));
            }
            full.push(part);
            if full.symlink_metadata().is_ok_and(|data| data.file_type().is_symlink()) {
                return Err(refused(path));
            }
        }
        Ok(full)
    }

    /// A path of something in the vault: not the vault itself.
    fn inside(&self, vault: &str, path: &str) -> Result<PathBuf> {
        if path.is_empty() {
            return Err(refused(path));
        }
        self.resolve(vault, path)
    }

    fn vault_list(&self) -> Result<Vec<String>> {
        let mut list = Vec::new();
        for item in fs::read_dir(&self.0)? {
            let item = item?;
            let name = item.file_name().to_string_lossy().into_owned();
            // Files keeps what it deletes in .Trash
            if item.file_type()?.is_dir() && !name.starts_with('.') {
                list.push(name);
            }
        }
        list.sort_by_key(|name| name.to_lowercase());
        Ok(list)
    }

    /// Makes a vault's folder; an empty one of that name is used as it is.
    fn make_vault(&self, vault: &str) -> Result<()> {
        let folder = self.resolve(vault, "")?;
        if folder.exists() && (!folder.is_dir() || fs::read_dir(&folder)?.next().is_some()) {
            return Err(exists(vault));
        }
        Ok(fs::create_dir_all(folder)?)
    }

    fn list(&self, vault: &str) -> Result<Vec<Entry>> {
        fn walk(folder: &Path, parent: &str, list: &mut Vec<Entry>) -> io::Result<()> {
            for item in fs::read_dir(folder)? {
                let item = item?;
                let name = item.file_name().to_string_lossy().into_owned();
                let path = if parent.is_empty() { name.clone() } else { format!("{parent}/{name}") };
                let kind = item.file_type()?;
                if kind.is_dir() {
                    list.push(Entry { path: path.clone(), kind: "Folder" });
                    // as DirectoryFileSystem does: named, not looked into
                    if name != "node_modules" && name != ".git" {
                        walk(&item.path(), &path, list)?;
                    }
                } else if kind.is_file() && !name.ends_with(PART) {
                    list.push(Entry { path, kind: "File" });
                }
            }
            Ok(())
        }
        let mut list = Vec::new();
        walk(&self.resolve(vault, "")?, "", &mut list)?;
        Ok(list)
    }

    /// When each file was last written (ms), to tell which changed while the app was away.
    fn time_list(&self, vault: &str) -> Result<Vec<(String, u64)>> {
        let mut list = Vec::new();
        for entry in self.list(vault)? {
            if entry.kind != "File" {
                continue;
            }
            // (one gone meanwhile is left out: it shows as removed)
            let Ok(time) = fs::metadata(self.inside(vault, &entry.path)?).and_then(|data| data.modified()) else { continue };
            let time = time.duration_since(std::time::UNIX_EPOCH).map_or(0, |time| time.as_millis() as u64);
            list.push((entry.path, time));
        }
        Ok(list)
    }

    fn read(&self, vault: &str, path: &str) -> Result<Vec<u8>> {
        Ok(fs::read(self.inside(vault, path)?)?)
    }

    /// Whole or not at all: an app closed in the middle of writing leaves the old file.
    fn write(&self, vault: &str, path: &str, data: &[u8]) -> Result<()> {
        // a vault deleted in the Files app does not come back as one note
        if !self.resolve(vault, "")?.is_dir() {
            return Err(VaultError { kind: "NotFound", message: format!("no vault “{vault}”") });
        }
        let file = self.inside(vault, path)?;
        if let Some(parent) = file.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut part = file.clone().into_os_string();
        part.push(PART);
        let result = fs::write(&part, data).and_then(|()| fs::rename(&part, &file));
        if result.is_err() {
            let _ = fs::remove_file(&part);
        }
        Ok(result?)
    }

    fn remove(&self, vault: &str, path: &str) -> Result<()> {
        let target = self.inside(vault, path)?;
        Ok(if target.is_dir() { fs::remove_dir_all(target)? } else { fs::remove_file(target)? })
    }

    fn rename(&self, vault: &str, from: &str, to: &str) -> Result<()> {
        let (source, target) = (self.inside(vault, from)?, self.inside(vault, to)?);
        // a name changed only in its capitals is the same file on some disks
        if target.exists() && from.to_lowercase() != to.to_lowercase() {
            return Err(exists(to));
        }
        if to.starts_with(&format!("{from}/")) {
            return Err(refused(to));
        }
        source.symlink_metadata()?;
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        Ok(fs::rename(source, target)?)
    }

    fn make_folder(&self, vault: &str, path: &str) -> Result<()> {
        Ok(fs::create_dir_all(self.inside(vault, path)?)?)
    }
}

// ---------------------------------------------------------------- what the page calls (off the main thread)

#[tauri::command(async)]
pub fn vault_list<R: Runtime>(app: AppHandle<R>) -> Result<Vec<String>> {
    Place::of(&app)?.vault_list()
}

#[tauri::command(async)]
pub fn vault_make<R: Runtime>(app: AppHandle<R>, vault: String) -> Result<()> {
    Place::of(&app)?.make_vault(&vault)
}

#[tauri::command(async)]
pub fn file_list<R: Runtime>(app: AppHandle<R>, vault: String) -> Result<Vec<Entry>> {
    Place::of(&app)?.list(&vault)
}

#[tauri::command(async)]
pub fn file_time_list<R: Runtime>(app: AppHandle<R>, vault: String) -> Result<Vec<(String, u64)>> {
    Place::of(&app)?.time_list(&vault)
}

#[tauri::command(async)]
pub fn file_read<R: Runtime>(app: AppHandle<R>, vault: String, path: String) -> Result<Response> {
    Ok(Response::new(Place::of(&app)?.read(&vault, &path)?))
}

/// The bytes are the request's body; `vault` and `path` are headers, percent-encoded.
#[tauri::command(async)]
pub fn file_write<R: Runtime>(app: AppHandle<R>, request: Request<'_>) -> Result<()> {
    let header = |name: &str| -> Result<String> {
        let value = request.headers().get(name).and_then(|value| value.to_str().ok()).ok_or_else(|| refused(name))?;
        Ok(percent_decode_str(value).decode_utf8().map_err(|_| refused(value))?.into_owned())
    };
    let InvokeBody::Raw(data) = request.body() else {
        return Err(VaultError { kind: "Other", message: "a file is written as bytes".into() });
    };
    Place::of(&app)?.write(&header("vault")?, &header("path")?, data)
}

#[tauri::command(async)]
pub fn file_remove<R: Runtime>(app: AppHandle<R>, vault: String, path: String) -> Result<()> {
    Place::of(&app)?.remove(&vault, &path)
}

#[tauri::command(async)]
pub fn file_move<R: Runtime>(app: AppHandle<R>, vault: String, from: String, to: String) -> Result<()> {
    Place::of(&app)?.rename(&vault, &from, &to)
}

#[tauri::command(async)]
pub fn file_make_folder<R: Runtime>(app: AppHandle<R>, vault: String, path: String) -> Result<()> {
    Place::of(&app)?.make_folder(&vault, &path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn place(name: &str) -> Place {
        let root = std::env::temp_dir().join(format!("oi-vault-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let place = Place(root);
        place.make_vault("Note").unwrap();
        place
    }

    fn path_list(place: &Place) -> Vec<String> {
        let mut list: Vec<_> = place.list("Note").unwrap().into_iter().map(|entry| entry.path).collect();
        list.sort();
        list
    }

    #[test]
    fn writes_reads_moves_and_removes() {
        let place = place("file");
        place.write("Note", "Chem/日历.oi", "é".as_bytes()).unwrap();
        place.write("Note", "Chem/日历.oi", b"second").unwrap();
        assert_eq!(place.read("Note", "Chem/日历.oi").unwrap(), b"second");
        assert_eq!(path_list(&place), ["Chem", "Chem/日历.oi"]);
        place.rename("Note", "Chem", "Physics/Old").unwrap();
        assert_eq!(path_list(&place), ["Physics", "Physics/Old", "Physics/Old/日历.oi"]);
        place.make_folder("Note", "Empty").unwrap();
        place.remove("Note", "Physics").unwrap();
        assert_eq!(path_list(&place), ["Empty"]);
        assert_eq!(place.read("Note", "Gone.oi").unwrap_err().kind, "NotFound");
        fs::remove_dir_all(&place.0).unwrap();
    }

    #[test]
    fn refuses_a_path_out_of_the_vault() {
        let place = place("path");
        fs::write(place.0.join("secret"), "x").unwrap();
        for path in ["", "..", "../secret", "a/../../secret", "/secret", "a//b", "./a", "..\\secret", "a\0b"] {
            assert_eq!(place.read("Note", path).unwrap_err().kind, "Path", "{path:?}");
            assert_eq!(place.write("Note", path, b"x").unwrap_err().kind, "Path", "{path:?}");
            assert_eq!(place.remove("Note", path).unwrap_err().kind, "Path", "{path:?}");
            assert_eq!(place.rename("Note", "a", path).unwrap_err().kind, "Path", "{path:?}");
        }
        for vault in ["", ".", "..", "../x", ".Trash", "a/b"] {
            assert_eq!(place.make_vault(vault).unwrap_err().kind, "Path", "{vault:?}");
            assert_eq!(place.list(vault).unwrap_err().kind, "Path", "{vault:?}");
        }
        fs::remove_dir_all(&place.0).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_link() {
        let place = place("link");
        std::os::unix::fs::symlink("/etc", place.0.join("Note/etc")).unwrap();
        assert_eq!(place.read("Note", "etc/hosts").unwrap_err().kind, "Path");
        assert_eq!(path_list(&place), [""; 0]);
        fs::remove_dir_all(&place.0).unwrap();
    }

    #[test]
    fn keeps_what_is_there() {
        let place = place("keep");
        place.make_vault("Note").unwrap();
        place.write("Note", "A.oi", b"a").unwrap();
        place.write("Note", "B.oi", b"b").unwrap();
        assert_eq!(place.make_vault("Note").unwrap_err().kind, "Exists");
        assert_eq!(place.rename("Note", "A.oi", "B.oi").unwrap_err().kind, "Exists");
        assert_eq!(place.write("Gone", "A.oi", b"a").unwrap_err().kind, "NotFound");
        place.rename("Note", "A.oi", "a.oi").unwrap();
        assert_eq!(path_list(&place), ["B.oi", "a.oi"]);
        assert_eq!(place.vault_list().unwrap(), ["Note"]);
        fs::remove_dir_all(&place.0).unwrap();
    }
}
