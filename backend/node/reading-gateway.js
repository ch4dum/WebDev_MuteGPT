const READING_ENDPOINTS = [
  "/api/v1/horoscope",
  "/api/v1/numerology",
  "/api/v1/lucky-color",
  "/api/v1/thai-astrology",
  "/api/v1/tarot-reading",
];

function getBearerToken(req) {
  const auth = req.headers.authorization || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : "";
}

function getBangkokDayWindow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const start = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), -7, 0, 0));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start: start.toISOString(), end: end.toISOString() };
}

function parseContentRangeCount(headerValue) {
  const match = String(headerValue || "").match(/\/(\d+)$/);
  return match ? Number(match[1]) : 0;
}


function registerGatewayRoutes(app, {
  pythonApiUrl,
  getPublicConfig,
  getProxyErrorLabel = (pathname) => `Python API proxy error for ${pathname}:`,
}) {
  const sharedSecret = process.env.PYTHON_API_SHARED_SECRET;
  const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || "";
  const dailyReadingLimit = Number(process.env.DAILY_READING_LIMIT || 5);

  function missingPythonApiUrl(res) {
    return res.status(500).json({
      status: "error",
      detail: "PYTHON_API_URL is not configured. Deploy the Python FastAPI service separately and set this environment variable in Vercel.",
    });
  }

  async function getSupabaseUser(accessToken) {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!res.ok) return null;
    return res.json();
  }

  async function countUsageEvents(accessToken, userId) {
    const { start, end } = getBangkokDayWindow();
    const params = new URLSearchParams({
      select: "id",
      user_id: `eq.${userId}`,
      used_at: `gte.${start}`,
    });
    params.append("used_at", `lt.${end}`);

    const res = await fetch(`${supabaseUrl}/rest/v1/reading_usage_events?${params.toString()}`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
        Prefer: "count=exact",
        Range: "0-0",
      },
    });
    if (!res.ok) throw new Error(`Usage count failed: ${res.status}`);
    return parseContentRangeCount(res.headers.get("content-range"));
  }

  async function reserveReading(accessToken, pathname) {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/reserve_reading_usage`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_endpoint: pathname,
        p_daily_limit: dailyReadingLimit,
      }),
    });

    if (!res.ok) throw new Error(`Reading reservation failed: ${res.status}`);
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error("Reading reservation returned an invalid response");
    }

    const reservation = rows[0];
    if (typeof reservation?.allowed !== "boolean" || !Number.isInteger(reservation.used) || reservation.used < 0) {
      throw new Error("Reading reservation returned an invalid result");
    }
    return reservation;
  }

  async function enforceReadingLimit(req, pathname) {
    if (dailyReadingLimit <= 0) return { ok: true };
    if (!supabaseUrl || !supabaseAnonKey) return { ok: true };

    const accessToken = getBearerToken(req);
    if (!accessToken) {
      return {
        ok: false,
        status: 401,
        payload: { status: "error", detail: "Please sign in before requesting an AI reading." },
      };
    }

    const user = await getSupabaseUser(accessToken);
    if (!user?.id) {
      return {
        ok: false,
        status: 401,
        payload: { status: "error", detail: "Your login session is invalid or expired. Please sign in again." },
      };
    }

    try {
      const { allowed, used } = await reserveReading(accessToken, pathname);
      if (!allowed) {
        return {
          ok: false,
          status: 429,
          payload: {
            status: "error",
            detail: `วันนี้คุณใช้สิทธิ์ดูดวงครบ ${dailyReadingLimit} ครั้งแล้ว กลับมาใหม่พรุ่งนี้นะคะ`,
            limit: dailyReadingLimit,
            used,
          },
        };
      }
    } catch (error) {
      console.error("Reading usage limit error:", error);
      return {
        ok: false,
        status: 500,
        payload: {
          status: "error",
          detail: "Reading quota is temporarily unavailable. Please try again later.",
        },
      };
    }

    return { ok: true };
  }

  async function getReadingUsageStatus(req) {
    if (dailyReadingLimit <= 0) {
      return { ok: true, status: 200, payload: { limit: 0, used: 0, remaining: null, reset_timezone: "Asia/Bangkok" } };
    }

    const accessToken = getBearerToken(req);
    if (!accessToken) {
      return {
        ok: false,
        status: 401,
        payload: { status: "error", detail: "Please sign in to view your reading quota." },
      };
    }

    const user = await getSupabaseUser(accessToken);
    if (!user?.id) {
      return {
        ok: false,
        status: 401,
        payload: { status: "error", detail: "Your login session is invalid or expired. Please sign in again." },
      };
    }

    try {
      const used = await countUsageEvents(accessToken, user.id);
      return {
        ok: true,
        status: 200,
        payload: {
          limit: dailyReadingLimit,
          used,
          remaining: Math.max(dailyReadingLimit - used, 0),
          reset_timezone: "Asia/Bangkok",
        },
      };
    } catch (error) {
      console.error("Reading usage status error:", error);
      return {
        ok: false,
        status: 500,
        payload: {
          status: "error",
          detail: "Reading quota is not configured. Please run supabase/reading_usage_schema.sql in Supabase.",
        },
      };
    }
  }

  function proxyPost(pathname) {
    return async (req, res) => {
      if (!pythonApiUrl) return missingPythonApiUrl(res);

      try {
        const limitResult = await enforceReadingLimit(req, pathname);
        if (!limitResult.ok) {
          return res.status(limitResult.status).json(limitResult.payload);
        }

        const headers = { "Content-Type": "application/json" };
        if (sharedSecret) {
          headers["X-Python-API-Secret"] = sharedSecret;
        }

        const upstream = await fetch(`${pythonApiUrl}${pathname}`, {
          method: "POST",
          headers,
          body: JSON.stringify(req.body),
        });

        const payload = await upstream.text();
        res
          .status(upstream.status)
          .type(upstream.headers.get("content-type") || "application/json")
          .send(payload);
      } catch (error) {
        console.error(getProxyErrorLabel(pathname), error);
        res.status(502).json({
          status: "error",
          detail: "Unable to connect to Python API",
        });
      }
    };
  }

  app.get("/api/config", (req, res) => {
    res.json(getPublicConfig());
  });

  app.get("/api/v1/reading-usage", async (req, res) => {
    const result = await getReadingUsageStatus(req);
    res.status(result.status).json(result.payload);
  });

  app.get("/favicon.ico", (req, res) => {
    res.status(204).end();
  });

  for (const pathname of READING_ENDPOINTS) {
    app.post(pathname, proxyPost(pathname));
  }
}

module.exports = { registerGatewayRoutes };
