import { BrowserRouter, Routes, Route } from 'react-router-dom';
import NavBar from './components/NavBar';
import { ToastProvider } from './components/Toast';
import Dashboard from './pages/Dashboard';
import DeviceList from './pages/DeviceList';
import DeviceConfigPage from './pages/DeviceConfigPage';
import IRControlPage from './pages/IRControlPage';
import ChatWorkspace from './pages/ChatWorkspace';
import WhatsAppPage from './pages/WhatsAppPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <div className="flex min-h-screen bg-gray-900 text-white">
          <NavBar />
          <main className="flex-1 flex overflow-hidden">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/devices" element={<DeviceList />} />
              <Route path="/devices/:id/config" element={<DeviceConfigPage />} />
              <Route path="/devices/:id/ir" element={<IRControlPage />} />
              <Route path="/chat" element={<ChatWorkspace />} />
              <Route path="/whatsapp" element={<WhatsAppPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </main>
        </div>
      </ToastProvider>
    </BrowserRouter>
  );
}
