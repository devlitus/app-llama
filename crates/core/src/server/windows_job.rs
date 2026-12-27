//! Job Object de Windows que mata a los procesos asignados al cerrarse (sin huérfanos).
use std::io;
use std::os::windows::io::RawHandle;
use std::ptr;

use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
    SetInformationJobObject,
};

/// Job Object cuyo cierre termina todos los procesos asignados.
#[derive(Debug)]
pub struct KillOnCloseJob {
    handle: HANDLE,
}

// SAFETY: el handle de un Job Object es un identificador del kernel sin estado en
// espacio de usuario; las llamadas Win32 que lo usan son seguras entre hilos.
unsafe impl Send for KillOnCloseJob {}
// SAFETY: ver `Send`; `&self` solo permite operaciones atómicas del kernel sobre el handle.
unsafe impl Sync for KillOnCloseJob {}

impl KillOnCloseJob {
    pub fn new() -> io::Result<Self> {
        // SAFETY: ambos punteros nulos son válidos (atributos de seguridad y nombre opcionales).
        let handle = unsafe { CreateJobObjectW(ptr::null(), ptr::null()) };
        if handle.is_null() {
            return Err(io::Error::last_os_error());
        }
        // Desde aquí, `job` cierra el handle en `Drop` si la configuración falla.
        let job = Self { handle };
        job.enable_kill_on_close()?;
        Ok(job)
    }

    /// Asigna un proceso al job; `process` debe ser un handle de proceso válido.
    pub(super) fn assign(&self, process: RawHandle) -> io::Result<()> {
        // SAFETY: `self.handle` es un job válido mientras `self` vive; el kernel valida
        // `process` y devuelve error si no es un handle de proceso válido.
        let ok = unsafe { AssignProcessToJobObject(self.handle, process) };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    fn enable_kill_on_close(&self) -> io::Result<()> {
        // SAFETY: la estructura es de datos planos y cero es un valor válido para todos sus campos.
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { std::mem::zeroed() };
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        // SAFETY: `self.handle` es válido; `info` vive durante la llamada y el tamaño indicado
        // es el de la clase `JobObjectExtendedLimitInformation`.
        let ok = unsafe {
            SetInformationJobObject(
                self.handle,
                JobObjectExtendedLimitInformation,
                ptr::from_ref(&info).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            )
        };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
}

impl Drop for KillOnCloseJob {
    fn drop(&mut self) {
        // SAFETY: `handle` es propio, válido y se cierra una sola vez aquí.
        unsafe { CloseHandle(self.handle) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ptr;
    use windows_sys::Win32::System::JobObjects::{
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JobObjectExtendedLimitInformation, QueryInformationJobObject,
    };

    #[test]
    fn job_se_crea_con_kill_on_close() {
        let job = KillOnCloseJob::new().unwrap();
        // SAFETY: la estructura es de datos planos y cero es un valor válido para todos sus campos.
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { std::mem::zeroed() };
        // SAFETY: el handle es válido mientras `job` vive y `info` es un búfer del tamaño indicado.
        let ok = unsafe {
            QueryInformationJobObject(
                job.handle,
                JobObjectExtendedLimitInformation,
                ptr::from_mut(&mut info).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                ptr::null_mut(),
            )
        };
        assert_ne!(ok, 0);
        assert_eq!(
            info.BasicLimitInformation.LimitFlags,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        );
    }

    #[test]
    fn assign_handle_nulo_falla() {
        let job = KillOnCloseJob::new().unwrap();
        assert!(job.assign(ptr::null_mut()).is_err());
    }

    #[test]
    fn job_es_send_y_sync() {
        fn assert_send_sync<T: Send + Sync>() {}
        assert_send_sync::<KillOnCloseJob>();
    }
}
