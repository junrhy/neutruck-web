import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// PostgreSQL Connection Pool Setup
const databaseUrl = process.env.DATABASE_URL || "";
let pool = null;

function createPool(connStr) {
  if (!connStr) {
    console.warn("⚠️ [Database] No DATABASE_URL provided. Operating in disconnected mode.");
    return null;
  }

  let cleanUrl = connStr.trim();
  let isInternalRender = false;
  let isLocal = false;

  try {
    const parsed = new URL(cleanUrl);
    isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    // Render internal database host looks like: dpg-datjc2vavr4c73dph2ug-a (no dots in hostname)
    isInternalRender = parsed.hostname.startsWith("dpg-") && !parsed.hostname.includes(".");

    if (isInternalRender || isLocal) {
      parsed.searchParams.delete("sslmode");
      parsed.searchParams.set("sslmode", "disable");
      cleanUrl = parsed.toString();
      console.log(`🔌 [Database] Detected ${isInternalRender ? "Render Internal" : "Local"} database connection (SSL disabled).`);
    }
  } catch (err) {
    console.warn("⚠️ [Database] URL parse warning:", err.message);
  }

  const config = {
    connectionString: cleanUrl,
  };

  // Only enable SSL for external cloud hosts (e.g. *.render.com, Neon, Supabase)
  if (!isInternalRender && !isLocal && process.env.DB_SSL !== "false") {
    config.ssl = { rejectUnauthorized: false };
  } else {
    config.ssl = false;
  }

  const p = new pg.Pool(config);

  // Set default search path on every client connection
  p.on("connect", (client) => {
    client.query("SET search_path TO neutruck, public;").catch(() => {});
  });

  p.on("error", (err) => {
    console.error("❌ [Database Pool Error]", err.message);
  });

  return p;
}

if (databaseUrl) {
  pool = createPool(databaseUrl);
  // Test connection on startup
  pool
    .query("SELECT NOW()")
    .then(async (res) => {
      console.log("✅ [NeuTruck Database Connected]", res.rows[0]);
      await pool.query("CREATE SCHEMA IF NOT EXISTS neutruck;");
      await pool.query(`
        CREATE TABLE IF NOT EXISTS neutruck.allowed_ips (
          id VARCHAR(64) PRIMARY KEY,
          ip_address VARCHAR(64) NOT NULL UNIQUE,
          label VARCHAR(255) NOT NULL,
          description TEXT,
          is_active BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS neutruck.security_settings (
          setting_key VARCHAR(64) PRIMARY KEY,
          setting_value TEXT NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO neutruck.security_settings (setting_key, setting_value)
        VALUES ('ip_whitelist_enabled', 'false')
        ON CONFLICT (setting_key) DO NOTHING;
        CREATE TABLE IF NOT EXISTS neutruck.backup_history (
          id VARCHAR(64) PRIMARY KEY,
          filename VARCHAR(255) NOT NULL,
          file_size_bytes BIGINT DEFAULT 0,
          record_count INTEGER DEFAULT 0,
          created_by VARCHAR(64) NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          details JSONB
        );
        CREATE TABLE IF NOT EXISTS neutruck.pickup_origins (
          id VARCHAR(64) PRIMARY KEY,
          hub_name VARCHAR(255) NOT NULL,
          city_province VARCHAR(255) NOT NULL,
          contact_person VARCHAR(255),
          contact_phone VARCHAR(64),
          notes TEXT
        );
        ALTER TABLE neutruck.users ADD COLUMN IF NOT EXISTS geofence_enabled BOOLEAN DEFAULT FALSE;
        ALTER TABLE neutruck.users ADD COLUMN IF NOT EXISTS allowed_latitude NUMERIC(10, 7);
        ALTER TABLE neutruck.users ADD COLUMN IF NOT EXISTS allowed_longitude NUMERIC(10, 7);
        ALTER TABLE neutruck.users ADD COLUMN IF NOT EXISTS allowed_radius_meters INTEGER DEFAULT 1000;
        ALTER TABLE neutruck.users ADD COLUMN IF NOT EXISTS geofence_label VARCHAR(255);
        ALTER TABLE neutruck.users ADD COLUMN IF NOT EXISTS allowed_geofences JSONB;
        ALTER TABLE neutruck.driver_profiles ADD COLUMN IF NOT EXISTS basic_pay NUMERIC(12, 2) DEFAULT 0;
        ALTER TABLE neutruck.helper_profiles ADD COLUMN IF NOT EXISTS basic_pay NUMERIC(12, 2) DEFAULT 0;
        ALTER TABLE neutruck.dispatch_jobs ADD COLUMN IF NOT EXISTS driver_overtime_hours NUMERIC(8, 2) DEFAULT 0;
        ALTER TABLE neutruck.dispatch_jobs ADD COLUMN IF NOT EXISTS helper_overtime_hours NUMERIC(8, 2) DEFAULT 0;
        ALTER TABLE neutruck.dispatch_jobs ADD COLUMN IF NOT EXISTS reference_number VARCHAR(128);
        ALTER TABLE neutruck.dispatch_jobs ADD COLUMN IF NOT EXISTS trip_type VARCHAR(64);
      `).catch((e) => console.warn("⚠️ [Security Tables Setup Warning]", e.message));
    })
    .catch((err) => {
      console.error("❌ [Database Connection Failed]", err.message);
      if (databaseUrl.includes("dpg-") && !databaseUrl.includes(".")) {
        console.error("💡 Hint: If your web service and database are in DIFFERENT Render regions, the internal URL cannot be resolved. Use Render's External Database URL instead.");
      }
    });
}

/**
 * Normalizes SQL queries for PostgreSQL:
 * 1. Converts ? parameters to $1, $2, $3 positional parameters
 * 2. Ensures search path or neutruck schema prefix
 */
function normalizeQuery(sql, binds = []) {
  let query = sql;
  if (!query) return { sql: "", binds: [] };

  // If query uses ?, replace sequentially with $1, $2, $3
  if (query.includes("?")) {
    let index = 1;
    query = query.replace(/\?/g, () => `$${index++}`);
  }

  return { sql: query, binds };
}

// Health Check
app.get("/api/health", async (req, res) => {
  let dbStatus = "disconnected";
  let dbError = null;
  if (pool) {
    try {
      await pool.query("SELECT 1");
      dbStatus = "connected";
    } catch (e) {
      dbStatus = "error";
      dbError = e.message;
    }
  }
  res.json({
    status: "ok",
    app: "NeuTruck Web",
    database: dbStatus,
    error: dbError,
    timestamp: new Date().toISOString()
  });
});

// SELECT Query Endpoint
app.post("/api/db/query", async (req, res) => {
  const { sql, binds = [] } = req.body;
  if (!pool) {
    return res.status(503).json({ error: "Database not configured. Please set DATABASE_URL." });
  }

  try {
    const normalized = normalizeQuery(sql, binds);
    const result = await pool.query(normalized.sql, normalized.binds);
    res.json({ rows: result.rows });
  } catch (err) {
    console.error("❌ Query Error:", err.message, "SQL:", sql);
    res.status(500).json({ error: err.message, query: sql });
  }
});

// EXECUTE Query Endpoint (INSERT / UPDATE / DELETE / DDL)
app.post("/api/db/execute", async (req, res) => {
  const { sql, binds = [] } = req.body;
  if (!pool) {
    return res.status(503).json({ error: "Database not configured. Please set DATABASE_URL." });
  }

  try {
    const normalized = normalizeQuery(sql, binds);
    const result = await pool.query(normalized.sql, normalized.binds);
    res.json({
      rowsAffected: result.rowCount || 0,
      rows: result.rows || [],
    });
  } catch (err) {
    console.error("❌ Execute Error:", err.message, "SQL:", sql);
    res.status(500).json({ error: err.message, query: sql });
  }
});

// Test Connection Endpoint
app.post("/api/db/test", async (req, res) => {
  const { connectionString } = req.body;
  const targetUrl = connectionString || databaseUrl;
  if (!targetUrl) {
    return res.status(400).json({ error: "No connection string provided" });
  }

  try {
    const testPool = createPool(targetUrl);
    const result = await testPool.query("SELECT NOW()");
    await testPool.end();
    res.json({ success: true, timestamp: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// SMS Dispatch Endpoint
app.post("/api/sms/send", async (req, res) => {
  const { phone, message } = req.body;
  console.log(`📱 [SMS Send Requested] To: ${phone}, Msg: ${message}`);
  res.json({ success: true, message: "SMS dispatched successfully" });
});

// ==============================================================================
// IP WHITELIST & SECURITY ACCESS CONTROL
// ==============================================================================

// Helper to extract client IP address
function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  let ip = forwarded ? forwarded.split(",")[0].trim() : (req.socket?.remoteAddress || req.ip || "");
  if (ip.startsWith("::ffff:")) {
    ip = ip.replace("::ffff:", "");
  }
  if (ip === "::1") ip = "127.0.0.1";
  return ip || "127.0.0.1";
}

// IP matching (exact match, wildcard prefix, localhost equivalence)
function ipMatches(clientIp, allowedPattern) {
  if (!clientIp || !allowedPattern) return false;
  const c = clientIp.trim();
  const p = allowedPattern.trim();
  if (p === "*" || p === "0.0.0.0/0") return true;
  if (c.toLowerCase() === p.toLowerCase()) return true;
  if ((c === "127.0.0.1" || c === "::1") && (p === "127.0.0.1" || p === "::1" || p === "localhost")) {
    return true;
  }
  // Wildcard match e.g. 192.168.1.* or 10.0.*
  if (p.endsWith(".*")) {
    const prefix = p.slice(0, -2);
    if (c.startsWith(prefix + ".")) return true;
  }
  return false;
}

// In-memory fallback state if database is in disconnected mode
let fallbackSecuritySettings = { ip_whitelist_enabled: false };
let fallbackAllowedIps = [];

// GET IP Security Status & Whitelist List
app.get("/api/security/ip-status", async (req, res) => {
  const clientIp = getClientIp(req);
  let whitelistEnabled = false;
  let allowedIps = [];

  if (pool) {
    try {
      const settingsRes = await pool.query(
        "SELECT setting_value FROM neutruck.security_settings WHERE setting_key = 'ip_whitelist_enabled' LIMIT 1"
      );
      if (settingsRes.rows.length > 0) {
        whitelistEnabled = settingsRes.rows[0].setting_value === "true";
      }

      const ipsRes = await pool.query(
        "SELECT * FROM neutruck.allowed_ips ORDER BY created_at DESC"
      );
      allowedIps = ipsRes.rows;
    } catch (err) {
      console.warn("⚠️ [IP Status DB Query Error, using fallback]:", err.message);
      whitelistEnabled = fallbackSecuritySettings.ip_whitelist_enabled;
      allowedIps = fallbackAllowedIps;
    }
  } else {
    whitelistEnabled = fallbackSecuritySettings.ip_whitelist_enabled;
    allowedIps = fallbackAllowedIps;
  }

  // Determine if client is allowed
  let isAllowed = true;
  if (whitelistEnabled) {
    const activeIps = allowedIps.filter((item) => item.is_active === true || item.is_active === 1 || item.is_active === "t");
    if (activeIps.length === 0) {
      // If list is empty, avoid completely bricking localhost
      isAllowed = (clientIp === "127.0.0.1" || clientIp === "localhost");
    } else {
      isAllowed = activeIps.some((item) => ipMatches(clientIp, item.ip_address));
    }
  }

  res.json({
    clientIp,
    whitelistEnabled,
    isAllowed,
    allowedIps,
  });
});

// Toggle IP Whitelist Enforcement
app.post("/api/security/ip-whitelist/toggle", async (req, res) => {
  const { enabled } = req.body;
  const isEnabled = Boolean(enabled);
  const clientIp = getClientIp(req);

  fallbackSecuritySettings.ip_whitelist_enabled = isEnabled;

  if (pool) {
    try {
      await pool.query(
        `INSERT INTO neutruck.security_settings (setting_key, setting_value, updated_at)
         VALUES ('ip_whitelist_enabled', $1, CURRENT_TIMESTAMP)
         ON CONFLICT (setting_key) DO UPDATE SET setting_value = $1, updated_at = CURRENT_TIMESTAMP`,
        [String(isEnabled)]
      );

      // Safety guard: If enabling, ensure the current client's IP is automatically whitelisted so they don't lock themselves out!
      if (isEnabled) {
        const checkExisting = await pool.query(
          "SELECT id FROM neutruck.allowed_ips WHERE ip_address = $1",
          [clientIp]
        );
        if (checkExisting.rows.length === 0) {
          const id = "ip_" + Date.now();
          await pool.query(
            `INSERT INTO neutruck.allowed_ips (id, ip_address, label, description, is_active)
             VALUES ($1, $2, $3, $4, TRUE)`,
            [id, clientIp, "Current Device (Admin)", "Auto-authorized when whitelist was enabled"]
          );
        }
      }
    } catch (err) {
      console.error("❌ Toggle Error:", err.message);
      return res.status(500).json({ error: err.message });
    }
  }

  res.json({ success: true, enabled: isEnabled, clientIp });
});

// Add or Upsert Allowed IP
app.post("/api/security/ip-whitelist/add", async (req, res) => {
  const { ip_address, label, description } = req.body;
  if (!ip_address || !ip_address.trim()) {
    return res.status(400).json({ error: "IP address is required." });
  }

  const cleanIp = ip_address.trim();
  const cleanLabel = (label && label.trim()) || "Authorized Device";
  const cleanDesc = (description && description.trim()) || "";
  const id = "ip_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7);

  if (pool) {
    try {
      const result = await pool.query(
        `INSERT INTO neutruck.allowed_ips (id, ip_address, label, description, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (ip_address) DO UPDATE SET label = $3, description = $4, is_active = TRUE, updated_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [id, cleanIp, cleanLabel, cleanDesc]
      );
      return res.json({ success: true, item: result.rows[0] });
    } catch (err) {
      console.error("❌ Add IP Error:", err.message);
      return res.status(500).json({ error: err.message });
    }
  } else {
    const newItem = { id, ip_address: cleanIp, label: cleanLabel, description: cleanDesc, is_active: true };
    fallbackAllowedIps.push(newItem);
    return res.json({ success: true, item: newItem });
  }
});

// Delete Allowed IP
app.post("/api/security/ip-whitelist/delete", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).json({ error: "ID is required." });

  if (pool) {
    try {
      await pool.query("DELETE FROM neutruck.allowed_ips WHERE id = $1", [id]);
    } catch (err) {
      console.error("❌ Delete IP Error:", err.message);
      return res.status(500).json({ error: err.message });
    }
  } else {
    fallbackAllowedIps = fallbackAllowedIps.filter((i) => i.id !== id);
  }

  res.json({ success: true });
});

// Toggle Active/Inactive Status for an Allowed IP
app.post("/api/security/ip-whitelist/toggle-active", async (req, res) => {
  const { id, is_active } = req.body;
  if (!id) return res.status(400).json({ error: "ID is required." });

  const activeVal = Boolean(is_active);

  if (pool) {
    try {
      await pool.query(
        "UPDATE neutruck.allowed_ips SET is_active = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
        [activeVal, id]
      );
    } catch (err) {
      console.error("❌ Toggle Active Error:", err.message);
      return res.status(500).json({ error: err.message });
    }
  } else {
    const item = fallbackAllowedIps.find((i) => i.id === id);
    if (item) item.is_active = activeVal;
  }

  res.json({ success: true });
});

// Admin Unlock from Blocked Screen
app.post("/api/security/admin-unlock", async (req, res) => {
  const { username, password, label } = req.body;
  const clientIp = getClientIp(req);

  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required." });
  }

  const cleanUser = username.trim().toLowerCase();
  let isAdminValid = false;

  // Check built-in fallback admin
  if (cleanUser === "admin" && password === "password123") {
    isAdminValid = true;
  }

  if (!isAdminValid && pool) {
    try {
      const userRes = await pool.query(
        "SELECT * FROM neutruck.users WHERE LOWER(username) = $1 AND is_active = TRUE LIMIT 1",
        [cleanUser]
      );
      if (userRes.rows.length > 0) {
        const found = userRes.rows[0];
        if (found.password_hash === password && (found.role_id === 1 || String(found.role_id) === "1" || found.username.toLowerCase() === "admin")) {
          isAdminValid = true;
        }
      }
    } catch (err) {
      console.warn("⚠️ Admin verification query error:", err.message);
    }
  }

  if (!isAdminValid) {
    return res.status(401).json({ error: "Invalid administrator credentials." });
  }

  // Whitelist clientIp
  const id = "ip_" + Date.now();
  const cleanLabel = (label && label.trim()) || `Authorized by ${cleanUser}`;

  if (pool) {
    try {
      await pool.query(
        `INSERT INTO neutruck.allowed_ips (id, ip_address, label, description, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (ip_address) DO UPDATE SET label = $3, is_active = TRUE, updated_at = CURRENT_TIMESTAMP`,
        [id, clientIp, cleanLabel, `Unlocked by admin ${cleanUser}`]
      );
    } catch (err) {
      console.error("❌ Insert unlocked IP error:", err.message);
      return res.status(500).json({ error: err.message });
    }
  } else {
    fallbackAllowedIps.push({ id, ip_address: clientIp, label: cleanLabel, description: `Unlocked by admin ${cleanUser}`, is_active: true });
  }

  res.json({
    success: true,
    message: `IP address ${clientIp} has been authorized successfully.`,
    clientIp,
  });
});

// ==============================================================================
// DATA BACKUP, EXPORT, IMPORT & HISTORY
// ==============================================================================

const BACKUP_TABLES_META = [
  { name: "company_profile", label: "Company Profile", pk: ["id"], uniqueCols: ["id"] },
  { name: "roles", label: "Roles", pk: ["id"], uniqueCols: ["name"] },
  { name: "permissions", label: "Permissions", pk: ["id"], uniqueCols: ["id"] },
  { name: "role_permissions", label: "Role Permissions", pk: ["role_id", "permission_id"], uniqueCols: ["role_id", "permission_id"] },
  { name: "truck_models", label: "Truck Models", pk: ["id"], uniqueCols: ["name"] },
  { name: "roro_ports", label: "RoRo Ports", pk: ["id"], uniqueCols: ["id"] },
  { name: "roro_routes", label: "RoRo Routes", pk: ["id"], uniqueCols: ["id"] },
  { name: "dropoff_destinations", label: "Dropoff Destinations", pk: ["id"], uniqueCols: ["id"] },
  { name: "client_shippers", label: "Clients / Shippers", pk: ["id"], uniqueCols: ["id", "company_name"] },
  { name: "driver_profiles", label: "Driver Profiles", pk: ["id"], uniqueCols: ["id"] },
  { name: "helper_profiles", label: "Helper Profiles", pk: ["id"], uniqueCols: ["id"] },
  { name: "allowed_ips", label: "Allowed IPs", pk: ["id"], uniqueCols: ["ip_address"] },
  { name: "security_settings", label: "Security Settings", pk: ["setting_key"], uniqueCols: ["setting_key"] },
  { name: "truck_vehicles", label: "Truck Vehicles", pk: ["id"], uniqueCols: ["plate_number"] },
  { name: "dispatch_jobs", label: "Dispatch Jobs", pk: ["id"], uniqueCols: ["waybill_number"] },
  { name: "waybill_receipts", label: "Waybill Receipts", pk: ["id"], uniqueCols: ["id"] },
  { name: "fuel_topup_logs", label: "Fuel Topup Logs", pk: ["id"], uniqueCols: ["id"] },
  { name: "unit_inspection_logs", label: "Unit Inspection Logs", pk: ["id"], uniqueCols: ["id"] },
  { name: "maintenance_logs", label: "Maintenance Logs", pk: ["id"], uniqueCols: ["id"] },
  { name: "sms_logs", label: "SMS Logs", pk: ["id"], uniqueCols: ["id"] }
];

let fallbackBackupHistory = [];

// Helper to check for existing record by primary key or unique columns
async function findExistingRecord(client, meta, row) {
  // Check by PK first
  const pkConditions = [];
  const pkValues = [];
  let paramIdx = 1;
  for (const col of meta.pk) {
    if (row[col] !== undefined && row[col] !== null) {
      pkConditions.push(`${col} = $${paramIdx++}`);
      pkValues.push(row[col]);
    }
  }

  if (pkConditions.length === meta.pk.length && pkConditions.length > 0) {
    const pkRes = await client.query(
      `SELECT * FROM neutruck.${meta.name} WHERE ${pkConditions.join(" AND ")} LIMIT 1`,
      pkValues
    );
    if (pkRes.rows.length > 0) {
      return { isDuplicate: true, existingRow: pkRes.rows[0], matchedBy: meta.pk.join("+") };
    }
  }

  // Check unique columns (e.g. plate_number, waybill_number, ip_address, name)
  if (meta.uniqueCols && meta.uniqueCols.length > 0) {
    for (const uCol of meta.uniqueCols) {
      if (!meta.pk.includes(uCol) && row[uCol] !== undefined && row[uCol] !== null && row[uCol] !== "") {
        const uRes = await client.query(
          `SELECT * FROM neutruck.${meta.name} WHERE ${uCol} = $1 LIMIT 1`,
          [row[uCol]]
        );
        if (uRes.rows.length > 0) {
          return { isDuplicate: true, existingRow: uRes.rows[0], matchedBy: uCol };
        }
      }
    }
  }

  return { isDuplicate: false, existingRow: null };
}

// 1. GET Live Table Stats
app.get("/api/backup/stats", async (req, res) => {
  if (!pool) {
    return res.json({ totalRecords: 0, tables: [] });
  }

  try {
    let totalRecords = 0;
    const tables = [];

    for (const meta of BACKUP_TABLES_META) {
      try {
        const countRes = await pool.query(`SELECT COUNT(*) FROM neutruck.${meta.name}`);
        const count = parseInt(countRes.rows[0].count, 10) || 0;
        totalRecords += count;
        tables.push({
          name: meta.name,
          label: meta.label,
          count
        });
      } catch (err) {
        tables.push({
          name: meta.name,
          label: meta.label,
          count: 0
        });
      }
    }

    res.json({ totalRecords, tables });
  } catch (err) {
    console.error("❌ Backup stats error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// 2. GET Export Full JSON Backup
app.get("/api/backup/export", async (req, res) => {
  const exportedBy = req.query.exported_by || "admin";

  if (!pool) {
    return res.status(503).json({ error: "Database not connected. Cannot perform full backup." });
  }

  try {
    const backupData = {
      app: "FleetLogistics",
      version: "1.0",
      exported_at: new Date().toISOString(),
      exported_by: exportedBy,
      summary: {
        total_tables: BACKUP_TABLES_META.length,
        total_records: 0,
        table_counts: {}
      },
      tables: {}
    };

    let totalRecords = 0;

    for (const meta of BACKUP_TABLES_META) {
      try {
        const queryRes = await pool.query(`SELECT * FROM neutruck.${meta.name}`);
        const rows = queryRes.rows || [];
        backupData.tables[meta.name] = rows;
        backupData.summary.table_counts[meta.name] = rows.length;
        totalRecords += rows.length;
      } catch (err) {
        console.warn(`⚠️ Warning fetching table ${meta.name} for backup:`, err.message);
        backupData.tables[meta.name] = [];
        backupData.summary.table_counts[meta.name] = 0;
      }
    }

    backupData.summary.total_records = totalRecords;

    const jsonString = JSON.stringify(backupData, null, 2);
    const fileSizeBytes = Buffer.byteLength(jsonString, "utf8");

    // Format filename with local timestamp
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const filename = `data-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json`;

    // Record into backup_history table
    const backupId = "bkp_" + Date.now();
    try {
      await pool.query(
        `INSERT INTO neutruck.backup_history (id, filename, file_size_bytes, record_count, created_by, details)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          backupId,
          filename,
          fileSizeBytes,
          totalRecords,
          exportedBy,
          JSON.stringify({
            summary: backupData.summary.table_counts,
            source: "export",
            version: "1.0"
          })
        ]
      );
    } catch (hErr) {
      console.warn("⚠️ Failed to record backup_history in DB:", hErr.message);
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(jsonString);
  } catch (err) {
    console.error("❌ Backup export error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// 3. GET Backup History
app.get("/api/backup/history", async (req, res) => {
  if (!pool) {
    return res.json({ history: fallbackBackupHistory });
  }

  try {
    const historyRes = await pool.query(
      `SELECT id, filename, file_size_bytes, record_count, created_by, created_at, details
       FROM neutruck.backup_history
       ORDER BY created_at DESC
       LIMIT 100`
    );
    res.json({ history: historyRes.rows || [] });
  } catch (err) {
    console.error("❌ Fetch backup history error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// 4. DELETE Backup History Item
app.delete("/api/backup/history/:id", async (req, res) => {
  const { id } = req.params;
  if (!pool) {
    fallbackBackupHistory = fallbackBackupHistory.filter((item) => item.id !== id);
    return res.json({ success: true });
  }

  try {
    await pool.query("DELETE FROM neutruck.backup_history WHERE id = $1", [id]);
    res.json({ success: true, message: "History record deleted successfully." });
  } catch (err) {
    console.error("❌ Delete backup history error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// 5. POST Validate Backup File (Pre-Import Dry Run)
app.post("/api/backup/validate", async (req, res) => {
  const { backupData } = req.body;
  if (!backupData || typeof backupData !== "object") {
    return res.status(400).json({ valid: false, error: "Invalid backup data payload. Expected JSON object." });
  }

  const tables = backupData.tables || backupData.data || backupData;
  if (!tables || typeof tables !== "object") {
    return res.status(400).json({ valid: false, error: "Unrecognized backup file format: missing 'tables' or data content." });
  }

  if (!pool) {
    return res.status(503).json({ valid: false, error: "Database not connected. Cannot perform validation against live data." });
  }

  const client = await pool.connect();
  try {
    let totalIncoming = 0;
    let totalNew = 0;
    let totalDuplicates = 0;
    let totalInvalid = 0;
    const tableSummaries = [];

    for (const meta of BACKUP_TABLES_META) {
      const rows = tables[meta.name];
      if (!Array.isArray(rows)) continue;

      let tableIncoming = rows.length;
      let tableNew = 0;
      let tableDuplicates = 0;
      let tableInvalid = 0;
      const sampleDuplicates = [];

      for (const row of rows) {
        if (!row || typeof row !== "object") {
          tableInvalid++;
          continue;
        }

        // Check if primary key exists on row
        const hasPk = meta.pk.every((col) => row[col] !== undefined && row[col] !== null);
        if (!hasPk) {
          tableInvalid++;
          continue;
        }

        const dupResult = await findExistingRecord(client, meta, row);
        if (dupResult.isDuplicate) {
          tableDuplicates++;
          if (sampleDuplicates.length < 5) {
            const label = row.plate_number || row.waybill_number || row.company_name || row.name || row.id || `Row (PK: ${meta.pk.map((c) => row[c]).join(",")})`;
            sampleDuplicates.push(String(label));
          }
        } else {
          tableNew++;
        }
      }

      totalIncoming += tableIncoming;
      totalNew += tableNew;
      totalDuplicates += tableDuplicates;
      totalInvalid += tableInvalid;

      tableSummaries.push({
        table: meta.name,
        label: meta.label,
        incomingCount: tableIncoming,
        newCount: tableNew,
        duplicateCount: tableDuplicates,
        invalidCount: tableInvalid,
        sampleDuplicates
      });
    }

    res.json({
      valid: true,
      version: backupData.version || "1.0",
      exportedAt: backupData.exported_at || null,
      exportedBy: backupData.exported_by || null,
      totalIncoming,
      newRecords: totalNew,
      duplicateRecords: totalDuplicates,
      invalidRecords: totalInvalid,
      tables: tableSummaries
    });
  } catch (err) {
    console.error("❌ Validation error:", err.message);
    res.status(500).json({ valid: false, error: err.message });
  } finally {
    client.release();
  }
});

// 6. POST Import Backup Data
app.post("/api/backup/import", async (req, res) => {
  const { backupData, duplicateStrategy = "skip", importedBy = "admin" } = req.body;
  if (!backupData || typeof backupData !== "object") {
    return res.status(400).json({ success: false, error: "Invalid backup data payload." });
  }

  const tables = backupData.tables || backupData.data || backupData;
  if (!tables || typeof tables !== "object") {
    return res.status(400).json({ success: false, error: "Missing tables data in backup payload." });
  }

  if (!pool) {
    return res.status(503).json({ success: false, error: "Database not connected." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let totalInserted = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let totalErrors = 0;
    const tableBreakdown = {};

    for (const meta of BACKUP_TABLES_META) {
      const rows = tables[meta.name];
      if (!Array.isArray(rows) || rows.length === 0) continue;

      let inserted = 0;
      let updated = 0;
      let skipped = 0;
      let errors = 0;

      for (const row of rows) {
        if (!row || typeof row !== "object") {
          errors++;
          continue;
        }

        try {
          const dupResult = await findExistingRecord(client, meta, row);

          if (dupResult.isDuplicate) {
            if (duplicateStrategy === "skip") {
              skipped++;
              continue;
            } else if (duplicateStrategy === "overwrite") {
              // Update existing record
              const existing = dupResult.existingRow;
              const updateCols = [];
              const updateVals = [];
              let paramIdx = 1;

              for (const [key, val] of Object.entries(row)) {
                // Do not update primary keys
                if (meta.pk.includes(key)) continue;
                // Special safety guard: Do not overwrite system admin credentials or disable admin
                if (meta.name === "users" && (existing.username === "admin" || row.username === "admin")) {
                  if (key === "password_hash" || key === "is_active" || key === "role_id") continue;
                }

                updateCols.push(`${key} = $${paramIdx++}`);
                updateVals.push(typeof val === "object" && val !== null ? JSON.stringify(val) : val);
              }

              if (updateCols.length > 0) {
                // Add WHERE condition based on existing row PK
                const whereConditions = [];
                for (const pkCol of meta.pk) {
                  whereConditions.push(`${pkCol} = $${paramIdx++}`);
                  updateVals.push(existing[pkCol]);
                }

                await client.query(
                  `UPDATE neutruck.${meta.name} SET ${updateCols.join(", ")} WHERE ${whereConditions.join(" AND ")}`,
                  updateVals
                );
                updated++;
              } else {
                skipped++;
              }
            }
          } else {
            // Insert new record
            const insertCols = [];
            const insertVals = [];
            const placeholders = [];
            let paramIdx = 1;

            for (const [key, val] of Object.entries(row)) {
              insertCols.push(key);
              placeholders.push(`$${paramIdx++}`);
              insertVals.push(typeof val === "object" && val !== null ? JSON.stringify(val) : val);
            }

            if (insertCols.length > 0) {
              await client.query(
                `INSERT INTO neutruck.${meta.name} (${insertCols.join(", ")}) VALUES (${placeholders.join(", ")})`,
                insertVals
              );
              inserted++;
            }
          }
        } catch (rowErr) {
          console.warn(`⚠️ Error processing row in ${meta.name}:`, rowErr.message);
          errors++;
        }
      }

      totalInserted += inserted;
      totalUpdated += updated;
      totalSkipped += skipped;
      totalErrors += errors;

      tableBreakdown[meta.name] = { inserted, updated, skipped, errors };
    }

    await client.query("COMMIT");

    // Record import action in backup_history
    const importId = "imp_" + Date.now();
    const filename = `Data Import (${duplicateStrategy === "skip" ? "Skip Duplicates" : "Overwrite"})`;
    const jsonStr = JSON.stringify(backupData);

    try {
      await pool.query(
        `INSERT INTO neutruck.backup_history (id, filename, file_size_bytes, record_count, created_by, details)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          importId,
          filename,
          Buffer.byteLength(jsonStr, "utf8"),
          totalInserted + totalUpdated,
          importedBy,
          JSON.stringify({
            summary: tableBreakdown,
            source: "import",
            strategy: duplicateStrategy,
            inserted: totalInserted,
            updated: totalUpdated,
            skipped: totalSkipped,
            errors: totalErrors
          })
        ]
      );
    } catch (hErr) {
      console.warn("⚠️ Failed to record import in backup_history:", hErr.message);
    }

    res.json({
      success: true,
      message: `Import completed: ${totalInserted} inserted, ${totalUpdated} updated, ${totalSkipped} skipped, ${totalErrors} errors.`,
      stats: {
        inserted: totalInserted,
        updated: totalUpdated,
        skipped: totalSkipped,
        errors: totalErrors,
        details: tableBreakdown
      }
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Backup import error:", err.message);
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});


// Slack Incoming Webhook Proxy (avoids browser CORS restrictions)
app.post("/api/slack-notify", async (req, res) => {
  const { webhookUrl, text } = req.body || {};
  if (!webhookUrl || typeof webhookUrl !== "string" || !webhookUrl.startsWith("https://hooks.slack.com/")) {
    return res.status(400).json({ ok: false, error: "Invalid Slack Incoming Webhook URL." });
  }
  if (!text || typeof text !== "string") {
    return res.status(400).json({ ok: false, error: "Missing message text." });
  }
  try {
    const slackRes = await fetch(webhookUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const bodyText = await slackRes.text().catch(() => "");
    if (!slackRes.ok) {
      return res.status(slackRes.status).json({ ok: false, error: bodyText || `HTTP ${slackRes.status}` });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error("❌ Slack notify error:", err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Helper: Get current date (YYYY-MM-DD) & time (HH:MM) in Asia/Manila
function getManilaDateTime() {
  const now = new Date();
  const fmtDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const fmtTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return { dateStr: fmtDate, timeStr: fmtTime };
}

let cachedSlackConfig = null;

async function getSlackSchedulerConfig(forceRefresh = false) {
  if (cachedSlackConfig && !forceRefresh) return cachedSlackConfig;
  const defaults = {
    webhookUrl: "",
    enabled: false,
    sendTime: "18:00",
    lastSentDate: "",
  };
  if (!pool) return defaults;
  try {
    const res = await pool.query(
      `SELECT setting_key, setting_value FROM neutruck.security_settings
       WHERE setting_key IN ('slack_webhook_url', 'slack_daily_summary_enabled', 'slack_daily_summary_time', 'slack_daily_summary_last_sent')`
    );
    const map = {};
    for (const row of res.rows || []) {
      map[row.setting_key] = row.setting_value;
    }
    cachedSlackConfig = {
      webhookUrl: map.slack_webhook_url || "",
      enabled: map.slack_daily_summary_enabled === "true",
      sendTime: map.slack_daily_summary_time || "18:00",
      lastSentDate: map.slack_daily_summary_last_sent || "",
    };
    return cachedSlackConfig;
  } catch (err) {
    console.warn("⚠️ Failed to read Slack scheduler config:", err.message);
    return defaults;
  }
}

async function upsertSecuritySetting(key, value) {
  if (!pool) return;
  await pool.query(
    `INSERT INTO neutruck.security_settings (setting_key, setting_value, updated_at)
     VALUES ($1, $2, CURRENT_TIMESTAMP)
     ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP`,
    [key, String(value)]
  );
}

async function buildAndSendDailySlackSummary(overrideWebhookUrl) {
  if (!pool) {
    return { ok: false, error: "Database not connected." };
  }
  const cfg = await getSlackSchedulerConfig();
  const webhookUrl = (overrideWebhookUrl || cfg.webhookUrl || "").trim();
  if (!webhookUrl || !webhookUrl.startsWith("https://hooks.slack.com/")) {
    return { ok: false, error: "Valid Slack Incoming Webhook URL is required." };
  }

  const { dateStr } = getManilaDateTime();

  const [profRes, reqRes, jobRes, recRes] = await Promise.all([
    pool.query("SELECT company_name FROM neutruck.company_profile WHERE id = 1").catch(() => ({ rows: [] })),
    pool.query("SELECT status FROM neutruck.trip_requests WHERE requested_date LIKE $1 OR TO_CHAR(created_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') = $2", [`${dateStr}%`, dateStr]).catch(() => ({ rows: [] })),
    pool.query("SELECT delivery_status, freight_fee, fuel_allowance, driver_rate, helper_commission FROM neutruck.dispatch_jobs WHERE dispatch_date LIKE $1 AND (is_archived IS NULL OR is_archived = FALSE)", [`${dateStr}%`]).catch(() => ({ rows: [] })),
    pool.query("SELECT amount_paid FROM neutruck.waybill_receipts WHERE timestamp LIKE $1", [`${dateStr}%`]).catch(() => ({ rows: [] })),
  ]);

  const companyName = profRes.rows?.[0]?.company_name || "NeuTruck";
  const reqs = reqRes.rows || [];
  const jobs = jobRes.rows || [];
  const recs = recRes.rows || [];

  const reqPending = reqs.filter((r) => r.status === "Pending Confirmation").length;
  const reqConfirmed = reqs.filter((r) => r.status === "Confirmed").length;
  const reqDispatched = reqs.filter((r) => r.status === "Dispatched").length;
  const reqCancelled = reqs.filter((r) => r.status === "Cancelled").length;

  const validJobs = jobs.filter((j) => j.delivery_status !== "Draft" && j.delivery_status !== "Cancelled");
  const jobsCompleted = validJobs.filter((j) => j.delivery_status === "Delivered").length;
  const jobsInProgress = validJobs.length - jobsCompleted;
  const jobsCancelled = jobs.filter((j) => j.delivery_status === "Cancelled").length;

  const totalFreight = validJobs.reduce((s, j) => s + Number(j.freight_fee || 0), 0);
  const totalFuel = validJobs.reduce((s, j) => s + Number(j.fuel_allowance || 0), 0);
  const totalCrew = validJobs.reduce((s, j) => s + Number(j.driver_rate || 0) + Number(j.helper_commission || 0), 0);
  const totalCollected = recs.reduce((s, r) => s + Number(r.amount_paid || 0), 0);

  const fmtPhp = (n) => `₱${Math.round(n).toLocaleString("en-US")}`;

  const text = [
    `📊 *Daily Operations Summary — ${companyName}* (${dateStr})`,
    ``,
    `📥 *Trip Requests Today:* ${reqs.length}`,
    `• Pending: ${reqPending} | Confirmed: ${reqConfirmed} | Dispatched: ${reqDispatched} | Cancelled: ${reqCancelled}`,
    ``,
    `🚛 *Dispatches Today:* ${validJobs.length}`,
    `• Completed: ${jobsCompleted} | In Progress: ${jobsInProgress} | Cancelled: ${jobsCancelled}`,
    ``,
    `💰 *Financial Snapshot:*`,
    `• Gross Freight: ${fmtPhp(totalFreight)}`,
    `• Payments Collected: ${fmtPhp(totalCollected)}`,
    `• Fuel Allowance: ${fmtPhp(totalFuel)} | Crew Birada: ${fmtPhp(totalCrew)}`,
  ].join("\n");

  const slackRes = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!slackRes.ok) {
    const errText = await slackRes.text().catch(() => "");
    return { ok: false, error: errText || `HTTP ${slackRes.status}` };
  }
  await upsertSecuritySetting("slack_daily_summary_last_sent", dateStr).catch(() => {});
  if (cachedSlackConfig) {
    cachedSlackConfig.lastSentDate = dateStr;
  }
  return { ok: true, dateStr };
}

app.get("/api/slack-daily-summary/config", async (req, res) => {
  const cfg = await getSlackSchedulerConfig(true);
  res.json(cfg);
});

app.post("/api/slack-daily-summary/config", async (req, res) => {
  const { webhookUrl = "", enabled = false, sendTime = "18:00" } = req.body || {};
  try {
    await upsertSecuritySetting("slack_webhook_url", webhookUrl.trim());
    await upsertSecuritySetting("slack_daily_summary_enabled", Boolean(enabled));
    await upsertSecuritySetting("slack_daily_summary_time", sendTime || "18:00");
    cachedSlackConfig = {
      webhookUrl: webhookUrl.trim(),
      enabled: Boolean(enabled),
      sendTime: sendTime || "18:00",
      lastSentDate: cachedSlackConfig?.lastSentDate || "",
    };
    res.json({ ok: true });
  } catch (err) {
    console.error("❌ Save Slack scheduler config error:", err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/slack-daily-summary/send-now", async (req, res) => {
  const { webhookUrl } = req.body || {};
  try {
    const result = await buildAndSendDailySlackSummary(webhookUrl);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (err) {
    console.error("❌ Send daily Slack summary error:", err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Background Daily Slack Summary Scheduler (checks every 60 seconds in Asia/Manila)
setInterval(async () => {
  try {
    if (!pool) return;
    const cfg = await getSlackSchedulerConfig();
    if (!cfg.enabled || !cfg.webhookUrl) return;
    const { dateStr, timeStr } = getManilaDateTime();
    if (cfg.lastSentDate === dateStr) return;
    if (timeStr === cfg.sendTime) {
      console.log(`⏰ [Slack Scheduler] Sending daily summary for ${dateStr} (${timeStr} PH)...`);
      const res = await buildAndSendDailySlackSummary(cfg.webhookUrl);
      if (res.ok) {
        console.log(`✅ [Slack Scheduler] Daily summary sent for ${dateStr}.`);
      } else {
        console.warn(`⚠️ [Slack Scheduler] Failed:`, res.error);
      }
    }
  } catch (err) {
    console.warn("⚠️ [Slack Scheduler] Tick error:", err.message);
  }
}, 60 * 1000);

// =========================================================================
// EXTERNAL MULTI-TMS HANDOFF API (For Brokerage App -> Trucker TMS)
// =========================================================================
app.post("/api/external/trip-requests", async (req, res) => {
  if (!pool) {
    return res.status(503).json({ ok: false, error: "Database not connected." });
  }
  const configuredKey = process.env.TMS_API_KEY || "";
  if (configuredKey) {
    const provided = req.headers["x-api-key"] || "";
    if (provided !== configuredKey) {
      return res.status(401).json({ ok: false, error: "Invalid API key." });
    }
  }

  const {
    externalId,
    clientName,
    clientPhone,
    tripType = "Delivery",
    pickupLocation,
    dropoffLocation,
    requestedDate,
    vanSize,
    containerNumber,
    sealNumber,
    waybillNumber,
    referenceNumber,
    cargoDescription,
    notes,
    createdBy = "Brokerage Portal",
  } = req.body || {};

  if (!clientName || !pickupLocation || !dropoffLocation) {
    return res.status(400).json({ ok: false, error: "clientName, pickupLocation, and dropoffLocation are required." });
  }

  try {
    const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
    const host = req.headers["x-forwarded-host"] || req.get("host");
    const makeTrackingUrl = (reqId) =>
      host ? `${protocol}://${host}/?mode=track&req=${encodeURIComponent(reqId)}` : `/?mode=track&req=${encodeURIComponent(reqId)}`;

    // Idempotency check: if externalId is provided and already exists, return existing record without duplicating
    const cleanExternalId = externalId ? String(externalId).trim() : "";
    if (cleanExternalId) {
      const existingRes = await pool.query(
        "SELECT id, status FROM neutruck.trip_requests WHERE id = $1 LIMIT 1",
        [cleanExternalId]
      );
      if (existingRes.rows && existingRes.rows.length > 0) {
        const existing = existingRes.rows[0];
        return res.json({
          ok: true,
          deduplicated: true,
          requestId: existing.id,
          status: existing.status,
          trackingUrl: makeTrackingUrl(existing.id),
        });
      }
    }

    const now = new Date();
    const yymmdd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const id = cleanExternalId || `REQ-${yymmdd}-${Math.floor(100 + Math.random() * 900)}`;
    const reqDate = requestedDate || now.toISOString().replace("T", " ").substring(0, 16);
    const nowLabel = now.toLocaleString("en-PH", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    const history = [{ timestamp: nowLabel, status: "Pending Confirmation", note: `Pushed from ${createdBy}` }];

    await pool.query(
      `INSERT INTO neutruck.trip_requests (
        id, client_name, client_phone, trip_type, pickup_location, dropoff_location,
        requested_date, van_size, container_number, seal_number, waybill_number, reference_number,
        cargo_description, notes, status, status_history, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'Pending Confirmation',$15::jsonb,$16)`,
      [
        id,
        String(clientName).trim(),
        clientPhone ? String(clientPhone).trim() : null,
        String(tripType),
        String(pickupLocation).trim(),
        String(dropoffLocation).trim(),
        reqDate,
        vanSize ? String(vanSize).trim() : null,
        containerNumber ? String(containerNumber).trim().toUpperCase() : null,
        sealNumber ? String(sealNumber).trim().toUpperCase() : null,
        waybillNumber ? String(waybillNumber).trim() : null,
        referenceNumber ? String(referenceNumber).trim() : null,
        cargoDescription ? String(cargoDescription).trim() : null,
        notes ? String(notes).trim() : null,
        JSON.stringify(history),
        String(createdBy),
      ]
    );

    return res.json({ ok: true, deduplicated: false, requestId: id, status: "Pending Confirmation", trackingUrl: makeTrackingUrl(id) });
  } catch (err) {
    console.error("❌ External trip-request insert error:", err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/external/trip-requests/:id", async (req, res) => {
  if (!pool) {
    return res.status(503).json({ ok: false, error: "Database not connected." });
  }
  const configuredKey = process.env.TMS_API_KEY || "";
  if (configuredKey) {
    const provided = req.headers["x-api-key"] || "";
    if (provided !== configuredKey) {
      return res.status(401).json({ ok: false, error: "Invalid API key." });
    }
  }

  try {
    const reqRes = await pool.query("SELECT * FROM neutruck.trip_requests WHERE id = $1 LIMIT 1", [req.params.id]);
    if (!reqRes.rows || reqRes.rows.length === 0) {
      return res.status(404).json({ ok: false, error: "Trip request not found." });
    }
    const r = reqRes.rows[0];
    let linkedJob = null;
    if (r.linked_job_id) {
      const jobRes = await pool.query(
        "SELECT id, waybill_number, truck_plate, driver_name, delivery_status, current_location, status_history, dispatch_date, updated_at FROM neutruck.dispatch_jobs WHERE id = $1 LIMIT 1",
        [r.linked_job_id]
      );
      if (jobRes.rows && jobRes.rows.length > 0) {
        linkedJob = jobRes.rows[0];
      }
    }
    const effectiveStatus =
      r.status === "Dispatched" && linkedJob?.delivery_status === "Delivered" ? "Completed" : r.status;

    let latestLogLocation = null;
    let latestLogTime = null;
    if (Array.isArray(linkedJob?.status_history) && linkedJob.status_history.length > 0) {
      const withLoc = [...linkedJob.status_history].reverse().find((h) => h && (h.location || h.currentLocation));
      if (withLoc) {
        latestLogLocation = withLoc.location || withLoc.currentLocation || null;
        latestLogTime = withLoc.timestamp || withLoc.updatedAt || null;
      }
    }
    const resolvedLocation = linkedJob?.current_location || latestLogLocation || null;

    return res.json({
      ok: true,
      requestId: r.id,
      status: effectiveStatus,
      containerNumber: r.container_number || null,
      sealNumber: r.seal_number || null,
      waybillNumber: r.waybill_number || linkedJob?.waybill_number || null,
      truckPlate: linkedJob?.truck_plate || null,
      driverName: linkedJob?.driver_name || null,
      currentLocation: resolvedLocation,
      lastLocationUpdatedAt: latestLogTime || linkedJob?.updated_at || null,
      deliveryStatus: linkedJob?.delivery_status || null,
      cancellationReason: r.cancellation_reason || null,
    });
  } catch (err) {
    console.error("❌ External trip-request status error:", err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete("/api/external/trip-requests/:id", async (req, res) => {
  if (!pool) {
    return res.status(503).json({ ok: false, error: "Database not connected." });
  }
  const configuredKey = process.env.TMS_API_KEY || "";
  if (configuredKey) {
    const provided = req.headers["x-api-key"] || "";
    if (provided !== configuredKey) {
      return res.status(401).json({ ok: false, error: "Invalid API key." });
    }
  }
  try {
    const reqRes = await pool.query("SELECT id, status, linked_job_id FROM neutruck.trip_requests WHERE id = $1 LIMIT 1", [req.params.id]);
    if (!reqRes.rows || reqRes.rows.length === 0) {
      return res.json({ ok: true, deleted: true, alreadyGone: true });
    }
    const r = reqRes.rows[0];
    if (r.status !== "Pending Confirmation" && r.status !== "Cancelled") {
      return res.status(409).json({
        ok: false,
        error: `Cannot cancel/delete: request is already "${r.status}" on the TMS.`,
      });
    }
    await pool.query("DELETE FROM neutruck.trip_requests WHERE id = $1", [r.id]);
    return res.json({ ok: true, deleted: true, requestId: r.id });
  } catch (err) {
    console.error("❌ External trip-request delete error:", err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Serve Vite Static Files in Production
const distPath = path.join(__dirname, "dist");
app.use(express.static(distPath));

// Fallback to index.html for client-side routing
app.get("*", (req, res) => {
  res.sendFile(path.join(distPath, "index.html"), (err) => {
    if (err) {
      res.status(200).send("NeuTruck Web Server running. (Run 'npm run build' to generate frontend assets)");
    }
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 [NeuTruck Web] Server listening on port ${PORT}`);
});
