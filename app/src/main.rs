// Mini Editor como aplicativo. O editor continua o mesmo: aqui só existe a janela e o liga/desliga do servidor local.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::os::windows::{io::AsRawHandle, process::CommandExt};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const SEM_JANELA: u32 = 0x0800_0000;
struct Servidor(Mutex<Option<Child>>);
static PEDIU_FECHAR: AtomicU64 = AtomicU64::new(0);

// ao fechar: avisa se há exportação, salva os projetos abertos e só então libera a janela (o título é o sinal)
const FECHAR: &str = r#"(async () => {
  if (window.__fechando) return; window.__fechando = true;
  try {
    const M = [...document.querySelectorAll('#quadros iframe')].map(f => { try { return f.contentWindow.mini } catch { return null } }).filter(Boolean);
    const fila = await fetch('/api/fila').then(r => r.json()).catch(() => ({}));
    const grava = document.querySelector('#abasP .fala.on');
    if ((fila.on || M.some(m => m.ocupado()) || grava) && !confirm((grava ? 'Um feedback está sendo gravado e vai se perder.' : 'Há um vídeo exportando e ele vai parar.') + ' Fechar mesmo assim?')) return;
    await Promise.all(M.map(m => m.salva()));
    document.title = '__fechar__';
  } catch (e) { if (confirm('Não consegui salvar: ' + e.message + '\nFechar mesmo assim?')) document.title = '__fechar__'; }
  finally { window.__fechando = false; }
})()"#;

fn agora() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }

// pasta do editor: a que contém server.mjs, subindo a partir do executável
fn pasta_do_editor() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("MINI_EDITOR_PASTA") { return Some(PathBuf::from(p)).filter(|p| p.join("server.mjs").is_file()); }
    std::env::current_exe().ok()?.ancestors().skip(1).find(|p| p.join("server.mjs").is_file() && p.join("web").is_dir()).map(Path::to_path_buf)
}
fn porta(pasta: &Path) -> u16 {
    if let Some(p) = std::env::var("PORT").ok().and_then(|p| p.parse().ok()) { return p; }
    std::fs::read_to_string(pasta.join("config.json")).ok().and_then(|t| serde_json::from_str::<serde_json::Value>(t.trim_start_matches('\u{feff}')).ok()).and_then(|v| v["porta"].as_u64()).map(|p| p as u16).unwrap_or(4680)
}
fn responde(porta: u16) -> bool {
    let Ok(mut s) = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, porta)), Duration::from_millis(300)) else { return false };
    let _ = s.set_read_timeout(Some(Duration::from_millis(1500)));
    if write!(s, "GET /api/ping HTTP/1.0\r\nHost: localhost:{porta}\r\n\r\n").is_err() { return false; }
    let mut t = String::new(); let _ = s.take(4096).read_to_string(&mut t); t.contains("mini-editor")
}
// se o aplicativo cair, o Windows encerra junto o servidor e o que ele abriu
fn amarra(filho: &Child) {
    use windows_sys::Win32::System::JobObjects::*;
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null()); if job.is_null() { return; }
        let mut i: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed(); i.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(job, JobObjectExtendedLimitInformation, &i as *const _ as *const _, std::mem::size_of_val(&i) as u32);
        AssignProcessToJobObject(job, filho.as_raw_handle() as _);      // o handle fica aberto de propósito até o aplicativo sair
    }
}
fn liga(pasta: &Path, porta: u16) -> Result<Option<Child>, String> {
    if responde(porta) { return Ok(None); }                             // já estava ligado por fora: usa e não desliga
    let _ = std::fs::create_dir_all(pasta.join("cache"));
    let log = std::fs::File::create(pasta.join("cache").join("aplicativo.log")).ok();
    let mut c = Command::new("node"); c.arg("server.mjs").current_dir(pasta).env("PORT", porta.to_string()).env_remove("ABRIR").creation_flags(SEM_JANELA).stdin(Stdio::null());
    match log.and_then(|l| l.try_clone().ok().map(|m| (l, m))) { Some((l, m)) => { c.stdout(l).stderr(m); } None => { c.stdout(Stdio::null()).stderr(Stdio::null()); } }
    let mut f = c.spawn().map_err(|e| if e.kind() == std::io::ErrorKind::NotFound { "Não achei o Node.js neste PC. Instale em nodejs.org e abra de novo.".to_string() } else { format!("Não consegui ligar o editor: {e}") })?;
    amarra(&f);
    for _ in 0..150 {
        if responde(porta) { return Ok(Some(f)); }
        if let Ok(Some(_)) = f.try_wait() { return Err(format!("O editor não ligou. A porta {porta} pode estar em uso por outro programa.\nDetalhes em cache\\aplicativo.log")); }
        std::thread::sleep(Duration::from_millis(100));
    }
    let _ = f.kill(); Err("O editor demorou demais para ligar.\nDetalhes em cache\\aplicativo.log".into())
}
fn diz(j: &WebviewWindow, t: &str) { let _ = j.eval(format!("document.getElementById('m').textContent={}", serde_json::Value::from(t))); }
fn abre_fora(u: &str) { if u.starts_with("https://") || u.starts_with("http://") { let _ = Command::new("rundll32.exe").args(["url.dll,FileProtocolHandler", u]).spawn(); } }

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|a, _, _| { if let Some(j) = a.get_webview_window("editor") { let _ = j.unminimize(); let _ = j.set_focus(); } }))
        .manage(Servidor(Mutex::new(None)))
        .setup(|app| {
            let pasta = pasta_do_editor(); let porta = pasta.as_deref().map(porta).unwrap_or(4680);
            let j = WebviewWindowBuilder::new(app, "editor", WebviewUrl::App("index.html".into()))
                .title("Mini Editor").inner_size(1500.0, 900.0).min_inner_size(900.0, 600.0).maximized(true)
                .disable_drag_drop_handler()                            // soltar arquivos do Windows continua sendo do editor
                .on_navigation(move |u| { let ok = u.scheme() == "tauri" || u.host_str() == Some("tauri.localhost") || (u.host_str() == Some("localhost") && u.port_or_known_default() == Some(porta)) || u.scheme() == "about" || u.scheme() == "blob"; if !ok { abre_fora(u.as_str()); } ok })
                .on_new_window(|u, _| { abre_fora(u.as_str()); tauri::webview::NewWindowResponse::Deny })
                .on_document_title_changed(|j, t| { if t == "__fechar__" { let _ = j.destroy(); } else if !t.is_empty() { let _ = j.set_title(&t); } })
                .build()?;
            let h = app.handle().clone();
            std::thread::spawn(move || match pasta.ok_or_else(|| "Não achei a pasta do Mini Editor.\nDeixe o aplicativo dentro dela.".to_string()).and_then(|p| liga(&p, porta)) {
                Ok(f) => { *h.state::<Servidor>().0.lock().unwrap() = f; if let Ok(u) = format!("http://localhost:{porta}/").parse() { let _ = j.navigate(u); } }
                Err(e) => { std::thread::sleep(Duration::from_millis(600)); diz(&j, &e); }
            });
            Ok(())
        })
        .on_window_event(|j, e| if let WindowEvent::CloseRequested { api, .. } = e {
            let Some(w) = j.app_handle().get_webview_window("editor") else { return };
            if w.url().map(|u| u.host_str() != Some("localhost")).unwrap_or(true) { return; }        // ainda na tela de abertura
            let antes = PEDIU_FECHAR.swap(agora(), Ordering::SeqCst);
            if antes != 0 && agora() - antes < 1500 { return; }         // dois cliques seguidos no X: a página travou, fecha direto
            api.prevent_close(); let _ = w.eval(FECHAR);
        })
        .build(tauri::generate_context!()).expect("não consegui abrir a janela");
    app.run(|h, e| if let tauri::RunEvent::Exit = e { if let Some(mut f) = h.state::<Servidor>().0.lock().unwrap().take() { let _ = f.kill(); let _ = f.wait(); } });
}
