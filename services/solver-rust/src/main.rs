mod brkga;
mod ems;
mod models;

use std::net::SocketAddr;

use axum::{
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde_json::json;
use tower_http::limit::RequestBodyLimitLayer;

use crate::brkga::optimize_container;
use crate::models::OptimizeRequest;

const MAX_TOTAL_UNITS: u64 = 1_500;
const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;

async fn health() -> impl IntoResponse {
    Json(json!({ "status": "ok", "service": "cargoplan-solver-rust" }))
}

fn validate_request(req: &OptimizeRequest) -> Result<(), String> {
    if req.container.length_mm == 0
        || req.container.width_mm == 0
        || req.container.height_mm == 0
        || req.container.max_weight_g == 0
    {
        return Err("Dimensi dan kapasitas berat kontainer harus lebih besar dari 0".into());
    }
    let mut total_qty: u64 = 0;
    for item in &req.items {
        if item.length_mm == 0 || item.width_mm == 0 || item.height_mm == 0 || item.weight_g == 0 {
            return Err(format!("SKU {} memiliki dimensi atau berat tidak valid", item.sku));
        }
        total_qty = total_qty.saturating_add(item.qty as u64);
        if total_qty > MAX_TOTAL_UNITS {
            return Err(format!(
                "Total unit melebihi batas maksimum solver ({} unit)",
                MAX_TOTAL_UNITS
            ));
        }
    }
    Ok(())
}

async fn optimize_handler(Json(req): Json<OptimizeRequest>) -> impl IntoResponse {
    if let Err(msg) = validate_request(&req) {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))).into_response();
    }
    match tokio::task::spawn_blocking(move || optimize_container(&req)).await {
        Ok(resp) => (StatusCode::OK, Json(resp)).into_response(),
        Err(err) => {
            tracing::error!("Solver task failed: {err}");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": "Kalkulasi optimasi gagal dijalankan" })),
            )
                .into_response()
        }
    }
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .init();

    let bind_raw = std::env::var("SOLVER_BIND").unwrap_or_else(|_| "0.0.0.0:8081".to_string());
    let addr: SocketAddr = bind_raw
        .parse()
        .expect("SOLVER_BIND harus berupa alamat IP:PORT yang valid");

    let app = Router::new()
        .route("/health", get(health))
        .route("/optimize", post(optimize_handler))
        .layer(RequestBodyLimitLayer::new(MAX_BODY_BYTES));

    tracing::info!("CargoPlan 3D Rust solver listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("gagal bind port solver");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .expect("server error");
}
