const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const path = require("node:path");
const express = require("express");
const { registerGatewayRoutes } = require("../../backend/node/reading-gateway");

const tarotEndpoint = "/api/v1/tarot-reading";
const predictionTitle = "The E2E tarot prediction";
const user = { id: "e2e-user", email: "reader@example.test" };
const accessToken = "local-e2e-token";
const sharedSecret = "local-e2e-gateway-secret";

function mountGateway(app, origin) {
    const anonKey = "local-e2e-anon-key";
    const settings = {
        SUPABASE_URL: origin,
        SUPABASE_ANON_KEY: anonKey,
        PYTHON_API_SHARED_SECRET: sharedSecret,
        DAILY_READING_LIMIT: "5",
    };
    const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
    try {
        Object.assign(process.env, settings);
        registerGatewayRoutes(app, {
            pythonApiUrl: `${origin}/mock-fastapi`,
            getPublicConfig: () => ({ clientId: "", supabaseUrl: origin, supabaseKey: anonKey }),
        });
    } finally {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
}

async function startReadingFixture() {
    const app = express();
    const reservations = new Map();
    const upstreamStatuses = [];
    const readingRequests = [];
    const messages = [];
    let refundCount = 0;

    app.use(express.static(path.resolve(__dirname, "../../frontend"), { extensions: ["html"] }));
    app.use(express.json());

    app.use(["/auth/v1", "/rest/v1"], (req, res, next) => {
        if (req.get("authorization") !== `Bearer ${accessToken}`) return res.sendStatus(401);
        next();
    });
    app.get("/auth/v1/user", (_req, res) => res.json(user));
    app.get("/rest/v1/profiles", (_req, res) => res.json({
        full_name: "Test Reader",
        nickname: "E2E Reader",
        phone_last4: "0000",
        birth_date: "2000-01-01",
        gender: "other",
    }));
    app.get("/rest/v1/tarot_sessions", (_req, res) => res.json([]));
    app.post("/rest/v1/tarot_sessions", (_req, res) => res.status(201).json({ id: "e2e-session" }));
    app.patch("/rest/v1/tarot_sessions", (_req, res) => res.sendStatus(204));
    app.post("/rest/v1/tarot_messages", (req, res) => {
        messages.push(req.body);
        res.sendStatus(201);
    });
    app.post("/rest/v1/tarot_readings", (_req, res) => res.sendStatus(201));
    app.get("/rest/v1/reading_usage_events", (_req, res) => {
        res.set("Content-Range", reservations.size ? `0-0/${reservations.size}` : "*/0");
        res.json([]);
    });
    app.post("/rest/v1/rpc/reserve_reading_usage", (req, res) => {
        const { p_endpoint, p_daily_limit, p_release_token } = req.body;
        if (p_endpoint !== tarotEndpoint || p_daily_limit !== 5 || !p_release_token) return res.sendStatus(400);
        if (reservations.size >= p_daily_limit) {
            return res.json([{ allowed: false, used: reservations.size, reservation_id: null }]);
        }
        const id = randomUUID();
        reservations.set(id, p_release_token);
        res.json([{ allowed: true, used: reservations.size, reservation_id: id }]);
    });
    app.post("/rest/v1/rpc/release_reading_usage", (req, res) => {
        const { p_reservation_id, p_release_token } = req.body;
        const allowed = reservations.has(p_reservation_id) && reservations.get(p_reservation_id) === p_release_token;
        if (allowed) {
            reservations.delete(p_reservation_id);
            refundCount += 1;
        }
        res.json(allowed);
    });
    app.post(`/mock-fastapi${tarotEndpoint}`, (req, res) => {
        if (req.get("X-Python-API-Secret") !== sharedSecret) return res.sendStatus(403);
        readingRequests.push(req.body);
        const status = upstreamStatuses.shift() ?? 200;
        if (status !== 200) return res.status(status).json({ detail: "The reading service is temporarily unavailable." });
        res.json({ status: "success", prediction: `# ${predictionTitle}\n\nA local test prediction.` });
    });

    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = `http://127.0.0.1:${server.address().port}`;
    const close = () => new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
        server.closeAllConnections();
    });
    try {
        mountGateway(app, origin);
        return { origin, close, upstreamStatuses, readingRequests, messages, get refundCount() { return refundCount; } };
    } catch (error) {
        await close();
        throw error;
    }
}

async function signInForTest(page) {
    await page.addInitScript(({ user, accessToken }) => {
        localStorage.setItem("sb-127-auth-token", JSON.stringify({
            user,
            access_token: accessToken,
            refresh_token: "local-e2e-refresh-token",
            expires_at: Math.floor(Date.now() / 1000) + 3600,
        }));
    }, { user, accessToken });
}

module.exports = { predictionTitle, signInForTest, startReadingFixture };
