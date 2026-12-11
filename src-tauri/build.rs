use std::path::PathBuf;

fn main() {
    let manifest_dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let repo_dir = manifest_dir
        .parent()
        .expect("src-tauri must live under repo root");
    println!("cargo:rustc-env=SECOND_BRAIN_REPO_DIR={}", repo_dir.display());
    tauri_build::build()
}
