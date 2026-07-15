const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

const JWT_SECRET = process.env.JWT_SECRET || "super_secret_key_change_me_later";

// --- MONGOOSE DATABASE CONNECTION ---
const mongoURI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/taskmanager";

mongoose.connect(mongoURI)
  .then(() => console.log("💾 Connected to MongoDB successfully!"))
  .catch(err => console.error("Database connection failed:", err));

// --- MONGOOSE SCHEMAS (MODELS) ---
const UserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true }
});
const User = mongoose.model("User", UserSchema);

const TaskSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String },
  priority: { type: String, default: "Medium" },
  status: { type: String, default: "Todo" },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
});
const Task = mongoose.model("Task", TaskSchema);

// --- APP & MIDDLEWARE CONFIG ---
const app = express();

// 1. Updated CORS to accept requests from localhost and production builds smoothly
app.use(cors({
  origin: "*", 
  methods: ["GET", "POST", "PUT", "DELETE"],
  credentials: true
}));

app.use(express.json());

const server = http.createServer(app);

// 2. Updated Socket.io CORS rules to accept multi-origin environments
const io = new Server(server, {
  cors: { 
    origin: "*", 
    methods: ["GET", "POST", "PUT", "DELETE"] 
  }
});

// Auth Middleware to verify tokens on task routes
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Access token missing" });

  jwt.verify(token, JWT_SECRET, (err, decodedUser) => {
    if (err) return res.status(403).json({ error: "Invalid token" });
    req.user = decodedUser;
    next();
  });
};

// --- AUTHENTICATION API ROUTES ---
app.post("/api/auth/register", async (req, res) => {
  try {
    const { username, password } = req.body;
    const existing = await User.findOne({ username });
    if (existing) return res.status(400).json({ error: "Username already exists" });

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({ username, password: hashedPassword });
    await user.save();
    
    const token = jwt.sign({ id: user._id, username: user.username }, JWT_SECRET);
    res.json({ token, username: user.username });
  } catch (err) {
    res.status(500).json({ error: "Registration failed" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ error: "User not found" });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(400).json({ error: "Invalid password" });

    const token = jwt.sign({ id: user._id, username: user.username }, JWT_SECRET);
    res.json({ token, username: user.username });
  } catch (err) {
    res.status(500).json({ error: "Login failed" });
  }
});

// --- TASKS API ROUTES (PROTECTED) ---
app.get("/api/tasks", authenticateToken, async (req, res) => {
  try {
    const tasks = await Task.find({ user: req.user.id });
    res.json(tasks);
  } catch (err) {
    res.status(500).json({ error: "Could not fetch tasks" });
  }
});

app.post("/api/tasks", authenticateToken, async (req, res) => {
  try {
    const { title, description, priority } = req.body;
    const task = new Task({
      title,
      description,
      priority,
      user: req.user.id
    });
    await task.save();
    
    // Broadcast real-time update with user ID namespace
    io.emit("task_created", { task, userId: req.user.id });
    res.json(task);
  } catch (err) {
    res.status(500).json({ error: "Could not save task" });
  }
});

app.delete("/api/tasks/:id", authenticateToken, async (req, res) => {
  try {
    const task = await Task.findOneAndDelete({ _id: req.params.id, user: req.user.id });
    if (!task) return res.status(404).json({ error: "Task not found" });

    io.emit("task_deleted", { id: req.params.id, userId: req.user.id });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Could not delete task" });
  }
});

// --- SOCKET CONNECTION STATE ---
io.on("connection", (socket) => {
  console.log("🔌 Live client connected to websockets:", socket.id);
});

// 3. Dynamic port assignment (Render assigns ports dynamically using process.env.PORT)
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`🚀 Secure Server running on port ${PORT}`));