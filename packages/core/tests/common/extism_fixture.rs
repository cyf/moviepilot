#![allow(dead_code)]

use std::path::Path;
use std::process::Command;

pub const EXTISM_PRELUDE: &str = r#"
#[link(wasm_import_module = "extism:host/env")]
extern "C" {
    fn input_length() -> u64;
    fn input_load_u8(offset: u64) -> u8;
    fn length(offset: u64) -> u64;
    fn load_u8(offset: u64) -> u8;
    fn alloc(length: u64) -> u64;
    fn store_u8(offset: u64, byte: u8);
    fn output_set(offset: u64, length: u64);
}

#[link(wasm_import_module = "extism:host/user")]
extern "C" {
    fn mp_call(offset: u64) -> u64;
    fn mp_notify(offset: u64) -> u64;
    fn mp_publish(offset: u64) -> u64;
}

fn read_input() -> String {
    unsafe {
        let len = input_length() as usize;
        let mut buf = Vec::with_capacity(len);
        for i in 0..len {
            buf.push(input_load_u8(i as u64));
        }
        String::from_utf8_lossy(&buf).into_owned()
    }
}

fn write_output(s: &str) {
    let bytes = s.as_bytes();
    unsafe {
        let offset = alloc(bytes.len() as u64);
        for (i, &b) in bytes.iter().enumerate() {
            store_u8(offset + i as u64, b);
        }
        output_set(offset, bytes.len() as u64);
    }
}

fn alloc_str(s: &str) -> u64 {
    let bytes = s.as_bytes();
    unsafe {
        let offset = alloc(bytes.len() as u64);
        for (i, &b) in bytes.iter().enumerate() {
            store_u8(offset + i as u64, b);
        }
        offset
    }
}

fn read_mem(offset: u64) -> String {
    unsafe {
        let len = length(offset) as usize;
        let mut buf = Vec::with_capacity(len);
        for i in 0..len {
            buf.push(load_u8(offset + i as u64));
        }
        String::from_utf8_lossy(&buf).into_owned()
    }
}
"#;

pub fn compile_wasm(work_dir: &Path, name: &str, body: &str, dest_wasm: &Path) {
    let source = work_dir.join(format!("{name}.rs"));
    std::fs::write(&source, format!("{EXTISM_PRELUDE}\n{body}")).unwrap();
    let output = Command::new("rustc")
        .arg("--crate-type")
        .arg("cdylib")
        .arg("--target")
        .arg("wasm32-wasip1")
        .arg("-O")
        .arg(&source)
        .arg("-o")
        .arg(dest_wasm)
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "rustc wasm32-wasip1 failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
}
