use std::fs;
use std::path::Path;
use std::process::{Command, Output};
use std::sync::atomic::{AtomicU64, Ordering};
use serde_json;
use tauri::Manager;

static VISUAL_RUN_ID: AtomicU64 = AtomicU64::new(1);


fn run_cmd(program: &str, args: &[&str], cwd: &Path) -> Result<Output, String> {
    let output = Command::new(program).args(args).current_dir(cwd).output().map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(format!("{} failed:\n{}\n{}", program,
            String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr)));
    }
    Ok(output)
}


// Installed app: watchers are bundled as Tauri resources (see tauri.conf.json -> bundle.resources).
// `cargo tauri dev`: fall back to the source folder. Never rely on CARGO_MANIFEST_DIR alone:
// in a CI-built installer it points to the build machine, which does not exist on the user's PC.
fn watcher_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    if let Ok(resources) = app.path().resource_dir() {
        let bundled = resources.join("watchers");
        if bundled.is_dir() {
            // Windows: drop the \\?\ prefix, java/python/g++ do not like it.
            let text = bundled.to_string_lossy().to_string();
            return Ok(std::path::PathBuf::from(text.strip_prefix(r"\\?\").unwrap_or(&text)));
        }
    }
    let dev = Path::new(env!("CARGO_MANIFEST_DIR")).join("watchers");
    if dev.is_dir() { return Ok(dev); }
    Err("JavaLens watcher files not found (bundle resources missing).".to_string())
}

fn python_program() -> &'static str {
    if cfg!(windows) { "python" } else { "python3" }
}


fn temp_run_dir() -> Result<std::path::PathBuf, String> {
    let id = VISUAL_RUN_ID.fetch_add(1, Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!("notepad-visual-{}-{}", std::process::id(), id));
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    Ok(path)
}


fn copy_dir_recursive(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(from).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let src = entry.path();
        let dst = to.join(entry.file_name());
        if src.is_dir() {
            copy_dir_recursive(&src, &dst)?;
        } else if src.extension().and_then(|e| e.to_str()) == Some("class") {
            fs::copy(&src, &dst).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn cpp_tracer_binary(watchers_root: &Path) -> Result<std::path::PathBuf, String> {
    let watchers = watchers_root.join("cpp");
    let source = watchers.join("tracer.cpp");
    // Compiling tracer.cpp takes ~5 s: keep the binary and rebuild only when tracer.cpp is newer.
    let binary = std::env::temp_dir().join("notepad-visual-cpp-tracer");
    let modified = |p: &Path| fs::metadata(p).and_then(|m| m.modified()).ok();
    if let (Some(b), Some(s)) = (modified(&binary), modified(&source)) {
        if b >= s { return Ok(binary); }
    }
    let output = Command::new("g++")
        .args(["-std=c++17"])
        .arg(&source)
        .arg("-o").arg(&binary)
        .arg("-llldb")
        .output().map_err(|e| format!("Could not compile C++ Visual tracer: {e}"))?;
    if !output.status.success() {
        return Err(format!("C++ Visual tracer compilation failed:\n{}\n{}",
            String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr)));
    }
    Ok(binary)
}


#[tauri::command]
pub async fn visual_trace(app: tauri::AppHandle, language: String, source_path: String, source_content: String) -> Result<String, String> {
    let watchers = watcher_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || visual_trace_blocking(watchers, language, source_path, source_content))
        .await
        .map_err(|e| format!("Visual worker failed: {e}"))?
}

fn visual_trace_blocking(watchers: std::path::PathBuf, language: String, source_path: String, source_content: String) -> Result<String, String> {
    let source_abs = fs::canonicalize(&source_path).map_err(|e| format!("Resolve source path: {e}"))?;
    let source = source_abs.as_path();
    let ext = source.extension().and_then(|s| s.to_str()).unwrap_or("");
    let source_dir = source.parent().unwrap_or_else(|| Path::new("."));
    let run_dir = temp_run_dir()?;
    let cpp_preprocessed = if language == "cpp" && ["cpp", "cc", "cxx"].contains(&ext) {
        {
            let normal = source_dir.join(format!("{}.ii", source.file_stem().unwrap_or_default().to_string_lossy()));
            if normal.exists() { Some(source_dir.join(format!("{}.visual-{}.ii", source.file_stem().unwrap_or_default().to_string_lossy(), run_dir.file_name().unwrap_or_default().to_string_lossy()))) } else { Some(normal) }
        }
    } else { None };

    let result = (|| -> Result<String, String> {
        let output_file = run_dir.join("out.json");
        let output_abs = output_file.to_string_lossy().to_string();

        match language.as_str() {
            "python" if ext == "py" => {
                let staged_source = run_dir.join(source.file_name().ok_or("Source filename missing")?);
                fs::copy(source, &staged_source).map_err(|e| format!("Copy Python source: {e}"))?;
                let watcher = watchers.join("python/watcher.py").to_string_lossy().to_string();
                run_cmd(python_program(), &[&watcher, staged_source.to_str().ok_or("Invalid staged Python path")?, &output_abs], &run_dir)?;
                fs::read_to_string(output_file).map_err(|e| e.to_string())
            }
            "java" if ext == "java" => {
                let java_dir = watchers.join("java");
                let tracer_src = java_dir.join("Tracer.java");
                let user_classes = run_dir.join("user-classes");
                let tracer_classes = run_dir.join("tracer-classes");
                fs::create_dir_all(&user_classes).map_err(|e| e.to_string())?;
                fs::create_dir_all(&tracer_classes).map_err(|e| e.to_string())?;

                // Compile the user's Java source in its original working directory.
                run_cmd("javac", &["-g", "-d", source_dir.to_str().ok_or("Invalid source directory")?, source.to_str().ok_or("Invalid Java source path")?], source_dir)?;
                // Compile the tracer separately into temp.
                run_cmd("javac", &["--add-modules", "jdk.jdi", "-g", "-d", tracer_classes.to_str().ok_or("Invalid tracer class directory")?, tracer_src.to_str().ok_or("Invalid tracer path")?], &java_dir)?;

                let package = source_content.lines().find_map(|line| {
                    let t = line.trim();
                    t.strip_prefix("package ").map(|p| p.trim_end_matches(';').trim().to_string())
                });
                let class_name = source_content.lines().find_map(|line| {
                    let t = line.trim();
                    if t.contains("public class ") || t.contains("public record ") || t.contains("public enum ") || t.contains("public interface ") {
                        t.split_whitespace().collect::<Vec<_>>().windows(2)
                            .find(|w| ["class", "record", "enum", "interface"].contains(&w[0]))
                            .map(|w| w[1].trim_matches('{').to_string())
                    } else { None }
                }).unwrap_or_else(|| source.file_stem().unwrap_or_default().to_string_lossy().to_string());
                let main_class = if let Some(pkg) = package.as_deref().filter(|p| !p.is_empty()) { format!("{}.{}", pkg, class_name) } else { class_name };
                let package_dir = package.map(|p| source_dir.join(p.replace('.', &std::path::MAIN_SEPARATOR.to_string()))).unwrap_or_else(|| source_dir.to_path_buf());
                let staged_package_dir = package_dir.strip_prefix(source_dir).unwrap_or(Path::new(""));
                copy_dir_recursive(&package_dir, &user_classes.join(staged_package_dir))?;

                let classpath = std::env::join_paths([user_classes.as_path(), tracer_classes.as_path()]).map_err(|e| e.to_string())?.to_string_lossy().to_string();
                let output = run_cmd("java", &["--add-modules", "jdk.jdi", "-cp", &classpath, "Tracer", &main_class], &run_dir)?;
                let ndjson = String::from_utf8_lossy(&output.stdout);
                let snapshots: Vec<serde_json::Value> = ndjson.lines()
                    .filter(|line| !line.trim().is_empty())
                    .filter_map(|line| serde_json::from_str(line).ok())
                    .collect();
                let json = serde_json::to_string(&snapshots).map_err(|e| e.to_string())?;
                fs::write(&output_file, &json).map_err(|e| e.to_string())?;
                fs::read_to_string(output_file).map_err(|e| e.to_string())
            }
            "cpp" if ["cpp", "cc", "cxx"].contains(&ext) => {
                let preprocessed = cpp_preprocessed.as_ref().ok_or("Preprocessed file path missing")?;
                // Preprocess in the source's working directory. Only the .ii file is staged.
                let payload = watchers.join("cpp/payload.hpp");
                run_cmd("g++", &["-std=c++20", "-g", "-O0", "-fno-omit-frame-pointer", "-include", payload.to_str().ok_or("Invalid payload path")?, "-E", source.to_str().ok_or("Invalid C++ source path")?, "-o", preprocessed.to_str().ok_or("Invalid preprocessed path")?], source_dir)?;
                let staged_ii = run_dir.join(preprocessed.file_name().ok_or("Preprocessed filename missing")?);
                fs::copy(preprocessed, &staged_ii).map_err(|e| format!("Copy preprocessed C++: {e}"))?;
                let injected = run_dir.join("injected.ii");
                let inject = watchers.join("cpp/inject.py").to_string_lossy().to_string();
                run_cmd(python_program(), &[&inject, staged_ii.to_str().ok_or("Invalid staged .ii path")?, "-o", injected.to_str().ok_or("Invalid injected path")?], &run_dir)?;
                let program = run_dir.join("program");
                run_cmd("g++", &["-std=c++20", "-g", "-O0", "-fno-omit-frame-pointer", "-rdynamic", "-x", "c++-cpp-output", injected.to_str().ok_or("Invalid injected source path")?, "-o", program.to_str().ok_or("Invalid binary path")?], &run_dir)?;
                let tracer = cpp_tracer_binary(&watchers)?;
                run_cmd(tracer.to_str().ok_or("Invalid tracer binary path")?, &[program.to_str().ok_or("Invalid program path")?, &output_abs], &run_dir)?;
                fs::read_to_string(output_file).map_err(|e| e.to_string())
            }
            _ => Err(format!("Unsupported language/extension: {} .{}", language, ext))
        }
    })();
    let _ = fs::remove_dir_all(&run_dir);
    if let Some(path) = cpp_preprocessed { let _ = fs::remove_file(path); }
    result
}


