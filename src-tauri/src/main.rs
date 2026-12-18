#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(windows)]
fn enforce_single_instance() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--migrate" || a == "--clean-dev-tx") {
        return;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateMutexW(
            lp_mutex_attributes: *const core::ffi::c_void,
            b_initial_owner: i32,
            lp_name: *const u16,
        ) -> *mut core::ffi::c_void;
        fn GetLastError() -> u32;
    }
    #[link(name = "user32")]
    extern "system" {
        fn FindWindowW(lp_class_name: *const u16, lp_window_name: *const u16) -> *mut core::ffi::c_void;
        fn ShowWindow(hwnd: *mut core::ffi::c_void, n_cmd_show: i32) -> i32;
        fn SetForegroundWindow(hwnd: *mut core::ffi::c_void) -> i32;
    }

    const ERROR_ALREADY_EXISTS: u32 = 183;
    let name: Vec<u16> = "Global\\XRO_GYM_SINGLE_INSTANCE_MUTEX\0".encode_utf16().collect();
    unsafe {
        let handle = CreateMutexW(core::ptr::null(), 0, name.as_ptr());
        if !handle.is_null() && GetLastError() == ERROR_ALREADY_EXISTS {
            let title: Vec<u16> = "XRO-GYM — مدیریت باشگاه\0".encode_utf16().collect();
            let hwnd = FindWindowW(core::ptr::null(), title.as_ptr());
            if !hwnd.is_null() {
                ShowWindow(hwnd, 9); // SW_RESTORE
                SetForegroundWindow(hwnd);
            }
            std::process::exit(0);
        }
        // Intentionally leak mutex handle for process lifetime
        let _ = handle;
    }
}

fn main() {
    #[cfg(windows)]
    enforce_single_instance();

    xro_gym_lib::run()
}
