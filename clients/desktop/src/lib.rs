use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, RunEvent, TitleBarStyle, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const SIDECAR_PORT: u16 = 1234;
const SIDECAR_URL: &str = "http://127.0.0.1:1234/";
const LAUNCH_AGENT_LABEL: &str = "com.charlesbeaumont.second-brain.sidecar";
const REPO_DIR: &str = env!("SECOND_BRAIN_REPO_DIR");
const TRAY_ICON_PNG: &[u8] = include_bytes!("../../../resources/TrayIcon.png");

fn sidecar_addr() -> SocketAddr {
    SocketAddr::from(([127, 0, 0, 1], SIDECAR_PORT))
}

fn is_sidecar_listening() -> bool {
    TcpStream::connect_timeout(&sidecar_addr(), Duration::from_millis(120)).is_ok()
}

fn is_external_http_url(url: &Url) -> bool {
    let scheme = url.scheme();
    if scheme != "http" && scheme != "https" {
        return false;
    }
    let host = url.host_str().unwrap_or("");
    let port = url.port_or_known_default();
    !((host == "127.0.0.1" || host == "localhost") && port == Some(SIDECAR_PORT))
}

fn open_in_default_browser(url: &Url) {
    let _ = Command::new("open")
        .arg(url.as_str())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
}

fn current_uid() -> Option<String> {
    let output = Command::new("id").arg("-u").output().ok()?;
    if !output.status.success() {
        return None;
    }
    let uid = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if uid.is_empty() { None } else { Some(uid) }
}

fn kickstart_launch_agent() -> bool {
    let Some(uid) = current_uid() else {
        return false;
    };
    let target = format!("gui/{}/{}", uid, LAUNCH_AGENT_LABEL);
    Command::new("launchctl")
        .args(["kickstart", "-k", &target])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn spawn_detached_sidecar() {
    let bundled = PathBuf::from("/Applications/Second Brain.app/Contents/Resources/sidecar/run.sh");
    let script = if bundled.exists() {
        bundled
    } else {
        PathBuf::from(REPO_DIR).join("scripts").join("sidecar.sh")
    };
    let _ = Command::new("/bin/bash")
        .arg(script)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
}

fn ensure_sidecar_ready(timeout: Duration) -> bool {
    if is_sidecar_listening() {
        return true;
    }
    if !kickstart_launch_agent() {
        spawn_detached_sidecar();
    }
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if is_sidecar_listening() {
            return true;
        }
        thread::sleep(Duration::from_millis(100));
    }
    false
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn sidecar_url() -> String {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{}?v={}", SIDECAR_URL, stamp)
}

fn load_sidecar_in_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if let Ok(url) = Url::parse(&sidecar_url()) {
            let _ = window.navigate(url);
        }
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let initial_url = if is_sidecar_listening() {
                WebviewUrl::External(Url::parse(&sidecar_url())?)
            } else {
                WebviewUrl::App(PathBuf::from("index.html"))
            };

            WebviewWindowBuilder::new(app, "main", initial_url)
                .title("Second Brain")
                .inner_size(960.0, 760.0)
                .min_inner_size(520.0, 460.0)
                .center()
                .visible(false)
                .title_bar_style(TitleBarStyle::Overlay)
                .hidden_title(true)
                .on_navigation(|url| {
                    if is_external_http_url(url) {
                        open_in_default_browser(url);
                        return false;
                    }
                    true
                })
                .on_new_window(|url, _features| {
                    if is_external_http_url(&url) {
                        open_in_default_browser(&url);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;

            let open_item = MenuItem::with_id(app, "open", "Open Second Brain", true, None::<&str>)?;
            let reload_item = MenuItem::with_id(app, "reload", "Reload", true, None::<&str>)?;
            let restart_item = MenuItem::with_id(
                app,
                "restart_helper",
                "Restart Background Helper",
                true,
                None::<&str>,
            )?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Second Brain", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[&open_item, &reload_item, &restart_item, &sep, &quit_item],
            )?;

            let icon = Image::from_bytes(TRAY_ICON_PNG)?;
            TrayIconBuilder::with_id("main-tray")
                .icon_templated(icon)
                .tooltip("Second Brain")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main_window(app),
                    "reload" => {
                        load_sidecar_in_main_window(app);
                        show_main_window(app);
                    }
                    "restart_helper" => {
                        let handle = app.clone();
                        thread::spawn(move || {
                            if !kickstart_launch_agent() {
                                spawn_detached_sidecar();
                            }
                            let deadline = Instant::now() + Duration::from_secs(15);
                            while Instant::now() < deadline {
                                if is_sidecar_listening() {
                                    break;
                                }
                                thread::sleep(Duration::from_millis(120));
                            }
                            load_sidecar_in_main_window(&handle);
                        });
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                })
                .build(app)?;

            let handle = app.handle().clone();
            if is_sidecar_listening() {
                show_main_window(&handle);
            } else {
                show_main_window(&handle);
                thread::spawn(move || {
                    if ensure_sidecar_ready(Duration::from_secs(15)) {
                        load_sidecar_in_main_window(&handle);
                    }
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error building Second Brain");

    app.run(|app_handle, event| {
        if let RunEvent::Reopen { .. } = event {
            show_main_window(app_handle);
        }
    });
}
