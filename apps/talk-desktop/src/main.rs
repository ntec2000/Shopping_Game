//! 까까바톡 윈도우 앱. 사이트 화면을 창에 담고, 창을 닫아도 알림이 오게 작업 표시줄 옆 아이콘으로 남는다.
//! 사이트 화면에는 PC의 파일이나 명령에 닿는 기능을 하나도 열어 주지 않는다(capabilities 없음).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_opener::OpenerExt;

const HOST: &str = "kkakkabatalk.com";
/// 간편 로그인만 창 안에서 연다. 나머지 주소는 PC의 브라우저로 보낸다
const LOGIN: [&str; 6] = ["kauth.kakao.com", "accounts.kakao.com", "nid.naver.com", "accounts.google.com", "accounts.google.co.kr", "accounts.youtube.com"];
/// 사이트가 '앱 안'임을 알게 하고, 알림을 누르면 숨은 창이 나오게 한다. SHOW는 켤 때마다 새로 정하는 주소라 다른 사이트는 알 수 없다
const INIT: &str = "if (location.origin === 'https://kkakkabatalk.com' && top === self) {
  Object.defineProperty(window, 'KkbDesk', { value: true });
  const focus = window.focus.bind(window);
  window.focus = () => { window.open('SHOW'); focus(); };
}";

/// 알림을 눌렀을 때 우리 화면이 부르는 주소. 숨은 창을 다시 보이게만 한다
fn show_url() -> String {
    let n = || std::hash::BuildHasher::build_hasher(&std::collections::hash_map::RandomState::new());
    format!("kkakkabatalk:{:016x}{:016x}", std::hash::Hasher::finish(&n()), std::hash::Hasher::finish(&n()))
}
fn ours(u: &Url) -> bool {
    u.scheme() == "https" && u.host_str() == Some(HOST) && u.port().is_none()
}
/// 처음에 잠깐 보이는 앱 안 화면(ui/index.html)
fn local(u: &Url) -> bool {
    u.host_str() == Some("tauri.localhost") || u.scheme() == "tauri"
}
fn stays(u: &Url) -> bool {
    ours(u) || local(u) || (u.scheme() == "https" && u.host_str().is_some_and(|h| LOGIN.contains(&h)))
}
/// PC의 다른 프로그램에 넘겨도 되는 주소
fn outside(u: &Url) -> bool {
    matches!(u.scheme(), "https" | "http" | "mailto" | "tel" | "sms")
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.as_ref().show(); // 화면이 다시 '보이는 중'이 된다
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--quiet"])))
        .setup(|app| {
            let (nav, popup) = (app.handle().clone(), app.handle().clone());
            let call = show_url();
            let quiet = std::env::args().any(|a| a == "--quiet"); // PC를 켤 때 저절로 시작하면 창을 띄우지 않는다
            let win = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("까까바톡")
                .inner_size(1180.0, 800.0)
                .min_inner_size(360.0, 560.0)
                .prevent_overflow() // 작은 노트북에서 창이 화면 밖으로 나가지 않게
                .center()
                .visible(!quiet)
                .disable_drag_drop_handler() // 대화방에 파일을 끌어다 놓기는 화면이 직접 받는다
                .additional_browser_args("--disable-features=msWebOOUI,msPdfOOUI --disable-background-timer-throttling --autoplay-policy=no-user-gesture-required")
                .initialization_script(INIT.replace("SHOW", &call))
                .on_navigation(move |u| {
                    if stays(u) { return true; }
                    if outside(u) { let _ = nav.opener().open_url(u.as_str(), None::<&str>); }
                    u.scheme() == "about" || u.scheme() == "blob"
                })
                .on_new_window(move |u, _| {
                    if u.as_str() == call { show(&popup); return NewWindowResponse::Deny; }
                    if ours(&u) || u.as_str() == "about:blank" { return NewWindowResponse::Allow; } // 탈퇴할 때 다시 로그인하는 작은 창
                    if outside(&u) { let _ = popup.opener().open_url(u.as_str(), None::<&str>); }
                    NewWindowResponse::Deny
                })
                .build()?;
            if quiet { let _ = win.as_ref().hide(); }

            let auto = app.autolaunch();
            let open = MenuItem::with_id(app, "open", "까까바톡 열기", true, None::<&str>)?;
            let boot = CheckMenuItem::with_id(app, "boot", "PC를 켤 때 시작", true, auto.is_enabled().unwrap_or(false), None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "끝내기", true, None::<&str>)?;
            let tick = boot.clone();
            TrayIconBuilder::new()
                .icon(app.default_window_icon().ok_or("아이콘 없음")?.clone())
                .tooltip("까까바톡")
                .menu(&Menu::with_items(app, &[&open, &boot, &quit])?)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, e| match e.id.as_ref() {
                    "open" => show(app),
                    "quit" => app.exit(0),
                    "boot" => {
                        let a = app.autolaunch();
                        let _ = if a.is_enabled().unwrap_or(false) { a.disable() } else { a.enable() };
                        let _ = tick.set_checked(a.is_enabled().unwrap_or(false));
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { show(tray.app_handle()); }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|w, e| {
            // 닫기는 숨기기. 화면에 '안 보이는 중'이라고 알려야 새 글이 윈도우 알림으로 온다
            if let WindowEvent::CloseRequested { api, .. } = e {
                if w.label() != "main" { return; }
                api.prevent_close();
                let _ = w.hide();
                if let Some(v) = w.app_handle().get_webview_window("main") { let _ = v.as_ref().hide(); }
            }
        })
        .run(tauri::generate_context!())
        .expect("까까바톡을 시작하지 못했습니다");
}

#[cfg(test)]
mod tests {
    use super::*;
    fn u(s: &str) -> Url { s.parse().unwrap() }

    #[test]
    fn 우리_주소와_로그인만_창_안에서() {
        for s in ["https://kkakkabatalk.com/#/talk", "https://accounts.kakao.com/login", "http://tauri.localhost/"] { assert!(stays(&u(s)), "{s}"); }
        for s in ["http://kkakkabatalk.com/", "https://kkakkabatalk.com.evil.kr/", "https://kkakkabatalk.com:8443/", "https://user@evil.kr/kkakkabatalk.com", "https://example.com/", "file:///C:/Windows/win.ini"] { assert!(!stays(&u(s)), "{s}"); }
    }
    #[test]
    fn 창을_부르는_주소는_켤_때마다_다르다() {
        let a = show_url();
        assert!(a != show_url() && u(&a).as_str() == a && !outside(&u(&a)) && !stays(&u(&a)));
    }
    #[test]
    fn 위험한_주소는_다른_프로그램에_넘기지_않는다() {
        for s in ["file:///C:/Windows/System32/calc.exe", "ms-settings:", "javascript:alert(1)", "search-ms:query=a", "data:text/html,a"] { assert!(!outside(&u(s)), "{s}"); }
        assert!(outside(&u("mailto:info@pathfinderlabs.kr")));
    }
}
