const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");

const app = express();

const UPLOAD_DIR = path.join(__dirname, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// CORS (फ्रंटएंड से fetch कॉल के लिए)
app.use(cors());
app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ extended: true, limit: "200mb" }));

// वीडियो को RAM के बजाय सीधे डिस्क पर सेव करें (100-150 MB के लिए ज़रूरी)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 300 * 1024 * 1024, // 300 MB तक की अनुमति
  },
});

// सर्वर स्टेटस चेक
app.get("/health", (req, res) => {
  res.json({ ok: true, timeoutMs: 120000 });
});

// ID 1 से 9 के लिए वीडियो अपलोड राउट
app.post("/api/upload/:id", upload.single("video"), async (req, res) => {
  const slotId = Number(req.params.id);

  if (!Number.isInteger(slotId) || slotId < 1 || slotId > 9) {
    if (req.file && req.file.path) {
      fs.unlink(req.file.path, () => {});
    }
    return res.status(400).json({ ok: false, error: "ID 1 se 9 ke beech honi chahiye" });
  }

  if (!req.file) {
    return res.status(400).json({ ok: false, error: "Video file nahi mili" });
  }

  const sizeMB = Number((req.file.size / (1024 * 1024)).toFixed(2));

  try {
    // यहाँ अपना आगे का प्रोसेसिंग / स्टोरेज या API कॉल जोड़ें
    return res.status(200).json({
      ok: true,
      slotId,
      fileName: req.file.filename,
      filePath: req.file.path,
      sizeMB,
    });
  } catch (err) {
    console.error(`Slot ${slotId} upload error:`, err);
    return res.status(500).json({ ok: false, error: "Server processing failed" });
  }
});

// Multer और अन्य एरर हैंडलर
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ ok: false, error: err.message });
  }
  console.error("Unhandled server error:", err);
  return res.status(500).json({ ok: false, error: "Internal server error" });
});

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

// 2 मिनट (120 सेकंड) का टाइमआउट
server.timeout = 120000;
server.requestTimeout = 120000;
server.headersTimeout = 125000;
server.keepAliveTimeout = 125000;
