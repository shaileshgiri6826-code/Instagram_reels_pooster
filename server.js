const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;
const UPLOAD_DIR = path.join(__dirname, "uploads");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    cb(null, safeName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 300 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (file.mimetype.startsWith("video/") || file.mimetype.startsWith("image/") || file.originalname.toLowerCase().endsWith(".mp4")) {
      cb(null, true);
    } else {
      cb(new Error("Only video or image files are allowed."));
    }
  }
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(UPLOAD_DIR));

app.get("/health", (_, res) => res.json({ ok: true }));

app.post("/api/upload-photo", upload.single("photo"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, error: "No photo file uploaded." });
  }
  const baseUrl = (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
  const url = `${baseUrl}/uploads/${encodeURIComponent(req.file.filename)}`;
  res.json({ ok: true, url });
});

app.post("/upload-reels", upload.array("videos", 20), (req, res) => {
  const files = req.files || [];
  const baseUrl = (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
  const fileUrls = files.map((f) => `${baseUrl}/uploads/${encodeURIComponent(f.filename)}`);
  const rawBodyUrls = (req.body.video_urls || "").toString();
  const bodyUrls = rawBodyUrls.split(",").map((u) => u.trim()).filter(Boolean);
  const allVideoUrls = [...fileUrls, ...bodyUrls];

  if (!allVideoUrls.length) {
    return res.status(400).json({ ok: false, error: "No video file or URL provided." });
  }

  const caption = (req.body.caption || "").toString();
  const shareToFeed = (req.body.share_to_feed || "true").toString();
  const apiVersion = (req.body.api_version || process.env.GRAPH_VERSION || "v21.0").toString();
  const igUserId = (req.body.ig_user_id || "").toString();
  const accessToken = (req.body.access_token || "").toString();

  const childEnv = {
    ...process.env,
    VIDEO_URLS: allVideoUrls.join(","),
    CAPTION: caption,
    SHARE_TO_FEED: shareToFeed,
    GRAPH_VERSION: apiVersion
  };
  if (igUserId && accessToken) {
    childEnv.IG_USER_ID = igUserId;
    childEnv.ACCESS_TOKEN = accessToken;
  }

  const child = spawn("python3", ["meta_reel_uploader.py"], { env: childEnv });

  let stdout = "";
  let stderr = "";

  child.stdout.on("data", (d) => { stdout += d.toString(); });
  child.stderr.on("data", (d) => { stderr += d.toString(); });

  child.on("close", (code) => {
    if (code !== 0) {
      return res.status(500).json({
        ok: false,
        exitCode: code,
        error: stderr || stdout || "Python script failed."
      });
    }
    res.json({ ok: true, videoUrls: allVideoUrls, logs: stdout });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
