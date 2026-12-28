use std::path::Path;

fn main() {
    println!("cargo:rerun-if-env-changed=PYO3_PYTHON");
    let config = pyo3_build_config::get();
    if let Some(lib_dir) = config.lib_dir() {
        println!("cargo:rustc-link-search=native={lib_dir}");
        if cfg!(windows) {
            if let Some(prefix) = Path::new(lib_dir).parent() {
                println!("cargo:rustc-link-search=native={}", prefix.display());
            }
        }
    }
}
