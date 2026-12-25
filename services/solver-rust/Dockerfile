# syntax=docker/dockerfile:1
FROM rust:1.100-slim-bookworm AS builder
WORKDIR /app

COPY Cargo.toml Cargo.lock* ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN useradd -r -u 10001 -s /usr/sbin/nologin solver
COPY --from=builder /app/target/release/cargoplan-solver-rust /usr/local/bin/cargoplan-solver-rust

USER solver
ENV SOLVER_BIND=0.0.0.0:8081
EXPOSE 8081
CMD ["/usr/local/bin/cargoplan-solver-rust"]
