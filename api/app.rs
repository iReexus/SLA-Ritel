use tower::ServiceBuilder;
use vercel_runtime::{Error, axum::VercelLayer, run};

#[tokio::main]
async fn main() -> Result<(), Error> {
    tracing_subscriber::fmt().with_ansi(false).without_time().init();
    let app = sla_ritel::router()?;
    run(ServiceBuilder::new().layer(VercelLayer::new()).service(app)).await
}
