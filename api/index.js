const express = require("express");
const cors = require("cors");
const { registerGatewayRoutes } = require("../backend/node/reading-gateway");

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

registerGatewayRoutes(app, {
  pythonApiUrl: (process.env.PYTHON_API_URL || "").replace(/\/$/, ""),
  getPublicConfig: () => ({
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    supabaseUrl: process.env.SUPABASE_URL || "",
    supabaseKey: process.env.SUPABASE_ANON_KEY || "",
  }),
});

module.exports = app;
