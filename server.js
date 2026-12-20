const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const dataDir = path.join(__dirname, "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const credsFile = path.join(dataDir, "credentials.json");

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => {
    const safeName = Date.now() + "-" + file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, safeName);
  },
});

const upload = multer({ storage });

app.use(express.json());
app.use("/uploads", express.static(uploadDir));
app.use(express.static(__dirname));

// HTML file serve
app.get("/", (_, res) => {
  res.sendFile(path.join(__dirname, "instagram-reels-poster-v4.html"));
});

// Save credentials on server so they persist across devices/browsers
app.post("/api/credentials", (req, res) => {
  try {
    const { igUserId, accessToken } = req.body || {};
    if (!igUserId || !accessToken) {
      return res.status(400).json({ error: "igUserId and accessToken are required." });
    }
    fs.writeFileSync(credsFile, JSON.stringify({ igUserId, accessToken }, null, 2), "utf8");
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Load saved credentials on server
app.get("/api/credentials", (_, res) => {
  try {
    if (!fs.existsSync(credsFile)) {
      return res.json({ igUserId: "", accessToken: "" });
    }
    const raw = fs.readFileSync(credsFile, "utf8");
    const parsed = JSON.parse(raw || "{}");
    return res.json({
      igUserId: parsed.igUserId || "",
      accessToken: parsed.accessToken || "",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Clear saved credentials
app.delete("/api/credentials", (_, res) => {
  try {
    if (fs.existsSync(credsFile)) fs.unlinkSync(credsFile);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Direct file upload & publish endpoint
app.post("/api/publish", upload.single("media"), async (req, res) => {
  try {
    const { type, igUserId, accessToken, caption } = req.body;

    if (!igUserId || !accessToken || !req.file) {
      return res.status(400).json({ error: "igUserId, accessToken and media file are required." });
    }

    // Save credentials automatically when publishing
    try {
      fs.writeFileSync(credsFile, JSON.stringify({ igUserId, accessToken }, null, 2), "utf8");
    } catch (_) {}

    const publicMediaUrl = `${req.protocol}://${req.get("host")}/uploads/${req.file.filename}`;

    // Step 1: Create media container on Meta Graph API
    const createParams = new URLSearchParams({
      access_token: accessToken,
      caption: caption || "",
    });

    if (type === "reel") {
      createParams.set("media_type", "REELS");
      createParams.set("video_url", publicMediaUrl);
    } else if (req.file.mimetype.startsWith("image/")) {
      createParams.set("image_url", publicMediaUrl);
    } else {
      createParams.set("media_type", "REELS");
      createParams.set("video_url", publicMediaUrl);
    }

    const createRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
      { method: "POST", body: createParams }
    );
    const createData = await createRes.json();

    if (createData.error) {
      return res.status(400).json({ error: createData.error.message, details: createData });
    }

    const creationId = createData.id;

    // Step 2: Publish the container
    const publishParams = new URLSearchParams({
      creation_id: creationId,
      access_token: accessToken,
    });

    const publishRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
      { method: "POST", body: publishParams }
    );
    const publishData = await publishRes.json();

    if (publishData.error) {
      return res.status(400).json({ error: publishData.error.message, details: publishData });
    }

    const publishedId = publishData.id;

    // Step 3: Fetch permalink of the published post/reel
    let permalink = "";
    try {
      const linkRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(publishedId)}?fields=permalink&access_token=${encodeURIComponent(accessToken)}`
      );
      const linkData = await linkRes.json();
      if (linkData && linkData.permalink) {
        permalink = linkData.permalink;
      }
    } catch (_) {}

    return res.json({
      success: true,
      creationId,
      publishedId,
      permalink,
      mediaUrl: publicMediaUrl,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
