use std::{fs, path::Path};
pub const SAMPLE:&str="// π\r\nmod a { pub fn parse() {} }\r\nmod b { fn parse() {} }\r\nstruct Boxed;\r\nenum Mode { One }\r\ntrait Read { fn read(); }\r\nimpl Boxed { fn run(\r\n &self) {} }\r\n#[test]\r\nfn works() {}";
pub fn fixture(root: &Path) {
    fs::create_dir_all(root.join("src")).unwrap();
    for (file, text) in [
        ("src/lib.rs", SAMPLE),
        ("src/bad.rs", "fn valid() {}\nfn broken("),
        (".gitignore", "secret.rs\n"),
        ("secret.rs", "fn hidden() {}"),
        ("note.txt", "hello"),
    ] {
        fs::write(root.join(file), text).unwrap();
    }
}
pub fn fingerprints(root: &Path) -> Vec<blake3::Hash> {
    [
        "src/lib.rs",
        "src/bad.rs",
        ".gitignore",
        "secret.rs",
        "note.txt",
    ]
    .iter()
    .map(|p| blake3::hash(&fs::read(root.join(p)).unwrap()))
    .collect()
}
