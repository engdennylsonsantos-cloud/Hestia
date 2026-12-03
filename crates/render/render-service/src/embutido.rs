//! Host do render **dentro do processo do app** (0.2.8, F1).
//!
//! Com a prévia nativa o render deixa de ser um sidecar separado: a janela filha onde ele desenha
//! pertence ao processo do app e o handle da janela do Tauri não atravessa processos (só X11 e
//! Windows permitem embutir, e o app quer a mesma arquitetura nas três plataformas). Este módulo
//! faz o que `main.rs` faz no sidecar (token, log, `Host`, `bind`), mas numa thread do app e sem
//! `stdout`/`--parent-pid`. **A interface não muda:** continua falando o protocolo 1.2 por
//! WebSocket de loopback (cena, câmera, settings, jobs) com o mesmo token e a mesma prova HMAC; o
//! único canal que sai de cena são os pixels, que agora vão direto para a janela
//! (`crate::nativo`).
//!
//! O `hello` anuncia `preview: "none"`: a interface não recebe quadros pelo fio.

use std::path::PathBuf;
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use crate::auth;
use crate::host::{init_preview, limits_for, Host};
use crate::lifecycle::{Args, Shutdown};
use crate::log::Logger;
use crate::AuthMode;

/// Como subir o host embutido.
#[derive(Debug, Clone)]
pub struct Config {
    /// Arquivo do token de pareamento (`0600`); o valor nunca sai daqui.
    pub token_file: PathBuf,
    /// Origens aceitas além das padrão (`tauri dev` serve de `http://127.0.0.1:<porta>`).
    pub extra_origins: Vec<String>,
    /// Log JSONL (padrão do sidecar quando `None`).
    pub log_file: Option<PathBuf>,
    /// **Só bancada/teste**: desliga o pareamento (como `--no-require-token` do sidecar). O app
    /// sempre passa `false`.
    pub sem_token: bool,
}

/// Host em execução.
pub struct Embutido {
    port: u16,
    shutdown: Shutdown,
    join: Option<JoinHandle<i32>>,
}

impl Embutido {
    /// Porta de loopback escolhida pelo sistema.
    #[must_use]
    pub const fn port(&self) -> u16 {
        self.port
    }

    /// `true` enquanto a thread do host roda.
    #[must_use]
    pub fn rodando(&self) -> bool {
        self.join.as_ref().is_some_and(|join| !join.is_finished())
    }

    /// Pede o encerramento e espera até `limite` (a thread solta o grafo e a superfície ao sair).
    /// Devolve `true` se a thread terminou no prazo.
    pub fn parar(&mut self, limite: Duration) -> bool {
        self.shutdown.stop();
        let Some(join) = self.join.take() else {
            return true;
        };
        let fim = Instant::now() + limite;
        while !join.is_finished() && Instant::now() < fim {
            std::thread::sleep(Duration::from_millis(10));
        }
        if join.is_finished() {
            let _ = join.join();
            true
        } else {
            // Presa num quadro de GPU: solta a thread (o processo vai sair).
            self.join = Some(join);
            false
        }
    }
}

/// Sobe o host na thread `hestia-render-host` e devolve a porta.
pub fn iniciar(config: Config) -> Result<Embutido, String> {
    render_atmosphere::aquecer_tabelas_cpu_em_segundo_plano();
    let mut args = Args {
        require_token: !config.sem_token,
        token_file: Some(config.token_file.clone()),
        log_file: config.log_file.clone(),
        ..Args::default()
    };
    for origem in &config.extra_origins {
        if !args.origins.contains(origem) {
            args.origins.push(origem.clone());
        }
    }
    let logger = match config.log_file.clone().or_else(Logger::default_path) {
        Some(path) => match Logger::open(path, args.log_level) {
            Ok(logger) => Arc::new(logger),
            Err(_) => Arc::new(Logger::disabled(args.log_level)),
        },
        None => Arc::new(Logger::disabled(args.log_level)),
    };
    let mode = if config.sem_token {
        AuthMode { token: None }
    } else {
        AuthMode {
            token: Some(auth::carregar_ou_criar(&config.token_file)?.token),
        }
    };
    // `none`: nenhum pixel no fio; o render desenha na janela (módulo `nativo`).
    let preview = init_preview(true, None);
    let shutdown = Shutdown::new();
    let host = Host::new(
        args.clone(),
        mode,
        preview,
        Arc::clone(&logger),
        shutdown.clone(),
        limits_for(args.max_frame_mb),
    );
    let listener = host.bind().map_err(|erro| format!("não foi possível escutar em loopback: {erro}"))?;
    let port = listener.local_addr().map_err(|erro| format!("listener sem endereço local: {erro}"))?.port();
    logger.info("lifecycle", &format!("host embutido em 127.0.0.1:{port} (pid {})", std::process::id()));
    let join = std::thread::Builder::new()
        .name("hestia-render-host".to_owned())
        .spawn(move || host.run(listener))
        .map_err(|erro| format!("não foi possível criar a thread do host: {erro}"))?;
    Ok(Embutido {
        port,
        shutdown,
        join: Some(join),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sobe_em_loopback_com_token_e_para_no_prazo() {
        let dir = std::env::temp_dir().join(format!("hestia-embutido-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut host = iniciar(Config {
            token_file: dir.join("token"),
            extra_origins: vec!["http://127.0.0.1:5173".to_owned()],
            log_file: None,
            sem_token: false,
        })
        .expect("host embutido sobe");
        assert!(host.port() > 0);
        assert!(host.rodando());
        assert!(host.parar(Duration::from_secs(5)), "o host para dentro do prazo");
        assert!(!host.rodando());
        let _ = std::fs::remove_dir_all(dir);
    }
}
