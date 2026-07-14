const express = require('express');
const http = require('http'); // Node's native HTTP module
const { Server } = require('socket.io'); // Socket.io Server class
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const mongoose = require('mongoose');

// Import our database structures
const User = require('./models/User');
const Task = require('./models/Task');

const app = express();
app.use(express.json());
app.use(cors());

// Create an HTTP server from the Express application instance
const server = http.createServer(app);

// Initialize Socket.io and configure CORS to allow connections from your frontend
const io = new Server(server, {
  cors: {
    origin: "http://localhost:5173", // Vite's default dev server port
    methods: ["GET", "POST", "PUT", "DELETE"]
  }
});

const JWT_SECRET = 'your-super-secret-key-change-this-in-production';
const MONGO_URI = 'mongodb://localhost:27017/taskmanager';

// --- CONNECT TO MONGODB ---
mongoose.connect(MONGO_URI)
  .then(() => console.log('Successfully connected to MongoDB!'))
  .catch(err => console.error('Database connection error:', err));

// --- WEBSOCKET CONNECTION MONITORING ---
io.on('connection', (socket) => {
  console.log(`A user connected: ${socket.id}`);
  
  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
  });
});

// --- SECURITY MIDDLEWARE ---
// This checks if the user is logged in before letting them create or view tasks
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Expects "Bearer <token>"

  if (!token) return res.status(401).json({ error: 'Access denied. Token missing.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token.' });
    req.user = user; // Stores user info (like id) in the request
    next();
  });
};

// --- USER ACCOUNT ROUTES ---

// 1. Register a new user
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Please enter all fields' });
    
    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ error: 'A user with this email already exists' });

    // Scramble the password so it's safe in the database
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    
    const newUser = new User({ email, passwordHash });
    await newUser.save();

    res.status(201).json({ message: 'User registered successfully!' });
  } catch (err) {
    res.status(500).json({ error: 'Server error during registration' });
  }
});

// 2. Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'Invalid email or password' });

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) return res.status(400).json({ error: 'Invalid email or password' });

    // Generate a secure JWT pass
    const token = jwt.sign({ id: user._id, email: user.email }, JWT_SECRET, { expiresIn: '1h' });
    res.json({ token, user: { id: user._id, email: user.email } });
  } catch (err) {
    res.status(500).json({ error: 'Server error during login' });
  }
});

// --- TASK CRUD ROUTES (PROTECTED) ---

// 1. Create a Task
app.post('/api/tasks', authenticateToken, async (req, res) => {
  try {
    const { title, description, status, priority, dueDate } = req.body;
    if (!title) return res.status(400).json({ error: 'Title is required' });

    const newTask = new Task({
      userId: req.user.id, // Links the task to the logged-in user
      title,
      description,
      status,
      priority,
      dueDate
    });

    await newTask.save();

    // 📢 Real-time broadcast to all connected clients
    io.emit('task_created', newTask);

    res.status(201).json(newTask);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create task' });
  }
});

// 2. Get all tasks for the logged-in user
app.get('/api/tasks', authenticateToken, async (req, res) => {
  try {
    const userTasks = await Task.find({ userId: req.user.id });
    res.json(userTasks);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// 3. Update a task
app.put('/api/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, status, priority, dueDate } = req.body;

    const updatedTask = await Task.findOneAndUpdate(
      { _id: id, userId: req.user.id }, // Make sure the user owns this task
      { title, description, status, priority, dueDate },
      { new: true, runValidators: true } // Returns the newly updated task
    );

    if (!updatedTask) return res.status(404).json({ error: 'Task not found or unauthorized' });

    // 📢 Real-time broadcast to all connected clients
    io.emit('task_updated', updatedTask);

    res.json(updatedTask);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// 4. Delete a task
app.delete('/api/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const deletedTask = await Task.findOneAndDelete({ _id: id, userId: req.user.id });
    
    if (!deletedTask) return res.status(404).json({ error: 'Task not found or unauthorized' });

    // 📢 Real-time broadcast to all connected clients
    io.emit('task_deleted', id);

    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete task' });
  }
});
// --- START SERVER ---
const PORT = 5000;
server.listen(PORT, () => console.log(`Real-time server active on http://localhost:${PORT}`));