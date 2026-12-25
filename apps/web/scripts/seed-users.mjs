import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

function loadEnvLocal() {
  const candidates = [
    path.resolve(process.cwd(), ".env.local"),
    path.resolve(process.cwd(), "../../.env"),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

loadEnvLocal();

const databaseUrl = process.env.DATABASE_URL;
const adminUser = process.env.ADMIN_USERNAME;
const adminPass = process.env.ADMIN_PASSWORD;
const opUser = process.env.OPERATOR_USERNAME;
const opPass = process.env.OPERATOR_PASSWORD;

if (!databaseUrl) {
  console.error("DATABASE_URL belum diset di environment atau .env.local");
  process.exit(1);
}

const accounts = [];
if (adminUser && adminPass) {
  accounts.push({ username: adminUser, displayName: "Admin Logistik", role: "ADMIN", password: adminPass });
}
if (opUser && opPass) {
  accounts.push({ username: opUser, displayName: "Operator Gudang", role: "OPERATOR_GUDANG", password: opPass });
}

if (accounts.length === 0) {
  console.error("Isi ADMIN_USERNAME/ADMIN_PASSWORD dan/atau OPERATOR_USERNAME/OPERATOR_PASSWORD terlebih dahulu.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  for (const acc of accounts) {
    if (acc.password.startsWith("CHANGE_ME")) {
      console.error(`Ganti nilai placeholder password untuk ${acc.username} sebelum menjalankan seed.`);
      process.exitCode = 1;
      break;
    }
    const hash = hashPassword(acc.password);
    await client.query(
      `INSERT INTO app_users (username, display_name, role, password_hash, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (username) DO UPDATE
         SET display_name = EXCLUDED.display_name,
             role = EXCLUDED.role,
             password_hash = EXCLUDED.password_hash,
             is_active = TRUE`,
      [acc.username, acc.displayName, acc.role, hash]
    );
    console.log(`Akun siap: ${acc.username} (${acc.role})`);
  }
} finally {
  await client.end();
}
