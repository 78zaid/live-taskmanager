import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';

// YOUR LIVE RENDER BACKEND LINK
const PRODUCTION_URL = 'https://taskmanager-backend-c8f9.onrender.com';

// Fallback logic: check if the browser window is local, otherwise use the live cloud address
const BACKEND_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' 
  ? 'http://localhost:5000' 
  : PRODUCTION_URL;

const socket = io(BACKEND_URL);
const API_URL = `${BACKEND_URL}/api`;

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [username, setUsername] = useState(localStorage.getItem('username') || '');
  const [authMode, setAuthMode] = useState('login'); // login or register
  const [authError, setAuthError] = useState('');

  // Auth form states
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');

  // Task states
  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('Medium');

  // Headers helper for axios requests
  const getHeaders = () => ({
    headers: { Authorization: `Bearer ${token}` }
  });

  // --- 1. RUN WHEN LOGGED IN OR TOKEN CHANGES ---
  useEffect(() => {
    if (!token) return;

    const fetchTasks = async () => {
      try {
        const response = await axios.get(`${API_URL}/tasks`, getHeaders());
        setTasks(response.data);
      } catch (err) {
        console.error("Error fetching tasks:", err);
      }
    };
    fetchTasks();

    // Safely extract current user ID once per token update
    let currentUserId = null;
    try {
      const payload = token.split('.')[1];
      if (payload) {
        const decodedUser = JSON.parse(atob(payload));
        currentUserId = decodedUser.id;
      }
    } catch (err) {
      console.error("Failed to decode token safely:", err);
    }

    // --- REAL-TIME WEBSOCKET WORK ---
    socket.on('task_created', (payload) => {
      // Safely match the task user ID using the verified variable
      if (currentUserId && payload.userId === currentUserId) {
        setTasks((prev) => [...prev, payload.task]);
      }
    });

    socket.on('task_deleted', (payload) => {
      // Safely match the task user ID using the verified variable
      if (currentUserId && payload.userId === currentUserId) {
        setTasks((prev) => prev.filter((t) => t._id !== payload.id));
      }
    });

    return () => {
      socket.off('task_created');
      socket.off('task_deleted');
    };
  }, [token]);

  // --- 2. AUTH HANDLERS ---
  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const endpoint = authMode === 'login' ? 'login' : 'register';
      const response = await axios.post(`${API_URL}/auth/${endpoint}`, {
        username: formUsername,
        password: formPassword
      });

      const { token: receivedToken, username: receivedName } = response.data;
      localStorage.setItem('token', receivedToken);
      localStorage.setItem('username', receivedName);
      setToken(receivedToken);
      setUsername(receivedName);
      setFormUsername('');
      setFormPassword('');
    } catch (err) {
      setAuthError(err.response?.data?.error || 'Authentication failed');
    }
  };

  const handleLogout = () => {
    localStorage.clear();
    setToken('');
    setUsername('');
    setTasks([]);
  };

  // --- 3. TASK HANDLERS ---
  const createTask = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;

    try {
      await axios.post(`${API_URL}/tasks`, { title, description, priority }, getHeaders());
      setTitle('');
      setDescription('');
    } catch (err) {
      console.error("Failed to create task:", err);
    }
  };

  const deleteTask = async (id) => {
    try {
      await axios.delete(`${API_URL}/tasks/${id}`, getHeaders());
    } catch (err) {
      console.error("Failed to delete task:", err);
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-xl shadow-md border border-gray-200 max-w-sm w-full">
          <h2 className="text-2xl font-bold text-center text-indigo-600 mb-6">🚀 TaskSpace</h2>
          <h3 className="text-lg font-semibold text-gray-700 mb-4 text-center">
            {authMode === 'login' ? 'Log In to Dashboard' : 'Register New Account'}
          </h3>
          {authError && <div className="bg-red-50 text-red-600 text-sm p-3 rounded mb-4 border border-red-200">{authError}</div>}
          
          <form onSubmit={handleAuth} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-600">Username</label>
              <input type="text" required className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:outline-none" value={formUsername} onChange={e => setFormUsername(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-600">Password</label>
              <input type="password" required className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:outline-none" value={formPassword} onChange={e => setFormPassword(e.target.value)} />
            </div>
            <button type="submit" className="w-full py-2 bg-indigo-600 text-white font-semibold rounded-md hover:bg-indigo-700 transition">
              {authMode === 'login' ? 'Connect' : 'Sign Up'}
            </button>
          </form>

          <p className="text-sm text-center text-gray-500 mt-6">
            {authMode === 'login' ? "Don't have an account?" : "Already have an account?"}{' '}
            <button className="text-indigo-600 font-medium hover:underline" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthError(''); }}>
              {authMode === 'login' ? 'Register here' : 'Login here'}
            </button>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans">
      <nav className="bg-white shadow-sm border-b border-gray-200 px-6 py-4 flex justify-between items-center">
        <h1 className="text-xl font-bold text-indigo-600">🚀 Live TaskSpace Dashboard</h1>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-600">Logged in as: <strong className="text-gray-900">{username}</strong></span>
          <button onClick={handleLogout} className="px-3 py-1 bg-red-50 text-red-600 text-xs font-semibold rounded border border-red-200 hover:bg-red-100 transition">
            Log Out
          </button>
        </div>
      </nav>

      <div className="max-w-6xl mx-auto p-4 md:p-8 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 h-fit">
          <h2 className="text-lg font-semibold text-gray-700 mb-4">Create New Task</h2>
          <form onSubmit={createTask} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-600">Task Title</label>
              <input type="text" required className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:outline-none" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Test DB persistence" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-600">Description</label>
              <textarea className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:outline-none" rows="2" value={description} onChange={e => setDescription(e.target.value)} placeholder="Add details..."></textarea>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-600">Priority Level</label>
              <select className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:outline-none" value={priority} onChange={e => setPriority(e.target.value)}>
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
              </select>
            </div>
            <button type="submit" className="w-full py-2 bg-indigo-600 text-white font-medium rounded-md hover:bg-indigo-700 shadow-sm transition">
              Send to Server
            </button>
          </form>
        </div>

        <div className="md:col-span-2 space-y-4">
          <h2 className="text-xl font-bold text-gray-800">Active Workspace ({tasks.length})</h2>
          <div className="space-y-3">
            {tasks.length === 0 ? (
              <div className="p-8 border-2 border-dashed border-gray-200 rounded-xl text-center text-gray-400">
                No saved database tasks found. Add a task to write it to MongoDB!
              </div>
            ) : (
              tasks.map(task => (
                <div key={task._id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex justify-between items-center gap-4 hover:shadow-md transition">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-gray-800 text-base">{task.title}</h3>
                      <span className={`px-2 py-0.5 text-xs font-semibold rounded ${task.priority === 'High' ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-gray-100 text-gray-700'}`}>{task.priority}</span>
                      <span className="px-2 py-0.5 text-xs font-semibold rounded bg-blue-50 text-blue-700">{task.status}</span>
                    </div>
                    {task.description && <p className="text-gray-500 text-sm mt-1">{task.description}</p>}
                  </div>
                  <button onClick={() => deleteTask(task._id)} className="p-2 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition" title="Delete Task">
                    🗑️
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}